package in.kaamsetu.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import org.apache.commons.pool2.impl.GenericObjectPoolConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.connection.RedisPassword;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.connection.lettuce.LettucePoolingClientConfiguration;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

/**
 * Production Redis cache & distributed rate-limiter backed by Lettuce connection pooling.
 *
 * <p>When {@code REDIS_HOST} is configured (Docker Compose, Cloud Shell, or Google Cloud
 * Memorystore for Redis), KaamSetu shares scheme catalog snapshots, monetization config,
 * PII-free AI answers, anonymous sessions, and per-IP rate limits across all Spring Boot
 * replicas. If Redis is not configured or temporarily unreachable, every operation degrades
 * gracefully to bounded in-memory fallbacks so the backend never crashes.
 */
@Service
public class RedisCacheService {

  private static final Logger log = LoggerFactory.getLogger(RedisCacheService.class);
  private static final String KEY_PREFIX = "kaamsetu:v1:";
  private static final int MAX_LOCAL_RATE_BUCKETS = 2000;

  private final ObjectMapper objectMapper;
  private final LettuceConnectionFactory connectionFactory;
  private final StringRedisTemplate redisTemplate;
  private final boolean configured;
  private final long schemesTtlSeconds;
  private final long configTtlSeconds;
  private final long aiCacheTtlSeconds;
  private final long verifyTtlSeconds;
  private final long sessionTtlSeconds;

  // Bounded local sliding-window fallback used only when Redis is disabled or temporarily down
  private final ConcurrentHashMap<String, Deque<Long>> localRateBuckets = new ConcurrentHashMap<>();

  public RedisCacheService(
      ObjectMapper objectMapper,
      @Value("${kaamsetu.redis.host:}") String host,
      @Value("${kaamsetu.redis.port:6379}") int port,
      @Value("${kaamsetu.redis.password:}") String password,
      @Value("${kaamsetu.redis.ssl:false}") boolean useSsl,
      @Value("${kaamsetu.redis.database:0}") int database,
      @Value("${kaamsetu.redis.timeout-ms:2000}") long timeoutMs,
      @Value("${kaamsetu.redis.pool-max-active:32}") int poolMaxActive,
      @Value("${kaamsetu.redis.schemes-ttl-seconds:300}") long schemesTtlSeconds,
      @Value("${kaamsetu.redis.config-ttl-seconds:60}") long configTtlSeconds,
      @Value("${kaamsetu.redis.ai-cache-ttl-seconds:1800}") long aiCacheTtlSeconds,
      @Value("${kaamsetu.redis.verify-ttl-seconds:3600}") long verifyTtlSeconds,
      @Value("${kaamsetu.redis.session-ttl-seconds:86400}") long sessionTtlSeconds) {
    this.objectMapper = objectMapper;
    this.schemesTtlSeconds = Math.max(15, schemesTtlSeconds);
    this.configTtlSeconds = Math.max(10, configTtlSeconds);
    this.aiCacheTtlSeconds = Math.max(60, aiCacheTtlSeconds);
    this.verifyTtlSeconds = Math.max(60, verifyTtlSeconds);
    this.sessionTtlSeconds = Math.max(300, sessionTtlSeconds);

    String cleanHost = host == null ? "" : host.trim();
    if (cleanHost.isEmpty()) {
      this.configured = false;
      this.connectionFactory = null;
      this.redisTemplate = null;
      log.info("Redis not configured (REDIS_HOST empty); using in-memory concurrency fallbacks.");
      return;
    }

    LettuceConnectionFactory factory = null;
    StringRedisTemplate template = null;
    try {
      RedisStandaloneConfiguration standalone = new RedisStandaloneConfiguration(cleanHost, port);
      standalone.setDatabase(Math.max(0, Math.min(15, database)));
      if (password != null && !password.isBlank()) {
        standalone.setPassword(RedisPassword.of(password));
      }

      GenericObjectPoolConfig<?> poolConfig = new GenericObjectPoolConfig<>();
      int safeMax = Math.max(4, Math.min(128, poolMaxActive));
      poolConfig.setMaxTotal(safeMax);
      poolConfig.setMaxIdle(Math.max(2, safeMax / 2));
      poolConfig.setMinIdle(2);
      poolConfig.setTestOnBorrow(false);
      poolConfig.setTestWhileIdle(true);

      LettucePoolingClientConfiguration.LettucePoolingClientConfigurationBuilder clientBuilder =
          LettucePoolingClientConfiguration.builder()
              .commandTimeout(Duration.ofMillis(Math.max(500, Math.min(10_000, timeoutMs))))
              .poolConfig(poolConfig);
      if (useSsl) {
        clientBuilder.useSsl();
      }

      factory = new LettuceConnectionFactory(standalone, clientBuilder.build());
      factory.afterPropertiesSet();

      template = new StringRedisTemplate(factory);
      template.afterPropertiesSet();

      try (var conn = template.getConnectionFactory().getConnection()) {
        String pong = conn.ping();
        log.info(
            "Redis connected (host={}:{}, ssl={}, poolMax={}, ping={})",
            cleanHost,
            port,
            useSsl,
            safeMax,
            pong);
      }
    } catch (Exception ex) {
      log.warn(
          "Redis initialized in degraded mode (host={}:{}, error={}); falling back to memory until reachable.",
          cleanHost,
          port,
          ex.getMessage());
    }

    this.configured = true;
    this.connectionFactory = factory;
    this.redisTemplate = template;
  }

  public boolean isConfigured() {
    return configured && redisTemplate != null;
  }

  public boolean isConnected() {
    if (!isConfigured()) {
      return false;
    }
    try (var conn = redisTemplate.getConnectionFactory().getConnection()) {
      String pong = conn.ping();
      return pong != null && !pong.isBlank();
    } catch (Exception ex) {
      return false;
    }
  }

  public String status() {
    if (!configured) {
      return "disabled-memory-fallback";
    }
    return isConnected() ? "connected" : "degraded-memory-fallback";
  }

  public long schemesTtlSeconds() {
    return schemesTtlSeconds;
  }

  public long configTtlSeconds() {
    return configTtlSeconds;
  }

  public long aiCacheTtlSeconds() {
    return aiCacheTtlSeconds;
  }

  public long verifyTtlSeconds() {
    return verifyTtlSeconds;
  }

  public long sessionTtlSeconds() {
    return sessionTtlSeconds;
  }

  public <T> Optional<T> getJson(String suffix, TypeReference<T> typeRef) {
    if (!isConfigured()) {
      return Optional.empty();
    }
    try {
      String raw = redisTemplate.opsForValue().get(KEY_PREFIX + sanitizeKeySuffix(suffix));
      if (raw == null || raw.isBlank()) {
        return Optional.empty();
      }
      return Optional.ofNullable(objectMapper.readValue(raw, typeRef));
    } catch (Exception ex) {
      log.debug("Redis GET fallback for {}: {}", suffix, ex.getMessage());
      return Optional.empty();
    }
  }

  public void putJson(String suffix, Object value, long ttlSeconds) {
    if (!isConfigured() || value == null) {
      return;
    }
    try {
      String json = objectMapper.writeValueAsString(value);
      redisTemplate
          .opsForValue()
          .set(KEY_PREFIX + sanitizeKeySuffix(suffix), json, Math.max(5, ttlSeconds), TimeUnit.SECONDS);
    } catch (Exception ex) {
      log.debug("Redis SET skipped for {}: {}", suffix, ex.getMessage());
    }
  }

  public void delete(String suffix) {
    if (!isConfigured()) {
      return;
    }
    try {
      redisTemplate.delete(KEY_PREFIX + sanitizeKeySuffix(suffix));
    } catch (Exception ex) {
      log.debug("Redis DEL skipped for {}: {}", suffix, ex.getMessage());
    }
  }

  /**
   * Distributed rate limit shared across all horizontally scaled Spring Boot instances.
   * Uses Redis atomic INCR + EXPIRE when Redis is reachable, falling back seamlessly to a bounded
   * local sliding window if Redis is disabled or temporarily unavailable.
   */
  public boolean tryConsumeRateLimit(
      String bucket, String clientKey, int maxRequests, long windowSeconds) {
    String safeBucket = sanitizeKeySuffix(bucket);
    String hashedClient = sha256Key(clientKey == null ? "unknown" : clientKey);

    if (isConfigured()) {
      String redisKey = KEY_PREFIX + "rl:" + safeBucket + ":" + hashedClient;
      try {
        Long count = redisTemplate.opsForValue().increment(redisKey);
        if (count != null) {
          if (count == 1L) {
            redisTemplate.expire(redisKey, Math.max(1, windowSeconds), TimeUnit.SECONDS);
          } else {
            Long ttl = redisTemplate.getExpire(redisKey, TimeUnit.SECONDS);
            if (ttl == null || ttl < 0) {
              redisTemplate.expire(redisKey, Math.max(1, windowSeconds), TimeUnit.SECONDS);
            }
          }
          return count <= maxRequests;
        }
      } catch (Exception ex) {
        log.debug("Redis rate-limit fallback for {}: {}", safeBucket, ex.getMessage());
      }
    }

    // Local bounded fallback
    if (localRateBuckets.size() > MAX_LOCAL_RATE_BUCKETS) {
      localRateBuckets.clear();
    }
    String localKey = safeBucket + ":" + hashedClient;
    long now = System.currentTimeMillis();
    long windowMs = Math.max(1, windowSeconds) * 1000L;
    Deque<Long> hits = localRateBuckets.computeIfAbsent(localKey, k -> new ArrayDeque<>());
    synchronized (hits) {
      while (!hits.isEmpty() && now - hits.peekFirst() >= windowMs) {
        hits.pollFirst();
      }
      if (hits.size() >= maxRequests) {
        return false;
      }
      hits.addLast(now);
      return true;
    }
  }

  /**
   * Produces a collision-resistant, injection-safe lowercase hex SHA-256 key from arbitrary inputs.
   */
  public String sha256Key(String... parts) {
    try {
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      for (String p : parts) {
        String normalized = p == null ? "" : p.trim().toLowerCase(Locale.ROOT);
        md.update(normalized.getBytes(StandardCharsets.UTF_8));
        md.update((byte) 0x1F);
      }
      return HexFormat.of().formatHex(md.digest()).substring(0, 32);
    } catch (Exception ex) {
      return Integer.toHexString(String.join("|", parts).hashCode());
    }
  }

  private static String sanitizeKeySuffix(String raw) {
    if (raw == null || raw.isBlank()) {
      return "default";
    }
    String cleaned = raw.trim().replaceAll("[^a-zA-Z0-9:_-]", "_");
    return cleaned.length() > 140 ? cleaned.substring(0, 140) : cleaned;
  }

  @PreDestroy
  public void shutdown() {
    if (connectionFactory != null) {
      try {
        connectionFactory.destroy();
      } catch (Exception ignored) {
        // Ignore shutdown errors
      }
    }
  }
}
