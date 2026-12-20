package in.kaamsetu.websocket;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.kaamsetu.service.VoiceSessionTokenService;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Bridges Browser WebRTC 16kHz PCM audio frames over /ws/live?token=... to
 * Gemini Live Interactions (gemini-4-live) using ephemeral Spring Session tokens.
 */
@Component
public class LiveVoiceWebSocketHandler extends TextWebSocketHandler {

  private static final Logger log = LoggerFactory.getLogger(LiveVoiceWebSocketHandler.class);

  private static final String LIVE_WS_ENDPOINT =
      "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

  private static final class UpstreamSession {
    final WebSocket upstream;
    final AtomicBoolean setupReady = new AtomicBoolean(false);

    UpstreamSession(WebSocket upstream) {
      this.upstream = upstream;
    }
  }

  private final VoiceSessionTokenService tokenService;
  private final ObjectMapper objectMapper;
  private final String apiKey;
  private final String liveModel;
  private final HttpClient httpClient = HttpClient.newHttpClient();
  private final ConcurrentHashMap<String, UpstreamSession> upstreamSessions =
      new ConcurrentHashMap<>();

  public LiveVoiceWebSocketHandler(
      VoiceSessionTokenService tokenService,
      ObjectMapper objectMapper,
      @Value("${kaamsetu.gemini.api-key:}") String apiKey,
      @Value("${kaamsetu.gemini.live-model:gemini-4-live}") String liveModel) {
    this.tokenService = tokenService;
    this.objectMapper = objectMapper;
    this.apiKey = apiKey == null ? "" : apiKey.trim();
    this.liveModel = liveModel;
  }

  @Override
  public void afterConnectionEstablished(WebSocketSession browserSession) throws Exception {
    if (apiKey.isEmpty() || "MY_GEMINI_API_KEY".equals(apiKey)) {
      sendJson(browserSession, Map.of("type", "error", "message", "GEMINI_API_KEY is not configured."));
      browserSession.close(CloseStatus.SERVICE_RESTARTED);
      return;
    }

    String token = null;
    if (browserSession.getUri() != null) {
      token = UriComponentsBuilder.fromUri(browserSession.getUri())
          .build()
          .getQueryParams()
          .getFirst("token");
    }

    Optional<Map<String, Object>> claimsOpt = tokenService.verifyToken(token);
    if (claimsOpt.isEmpty()) {
      sendJson(browserSession, Map.of("type", "error", "message", "Invalid or expired voice session token."));
      browserSession.close(CloseStatus.POLICY_VIOLATION);
      return;
    }

    Map<String, Object> claims = claimsOpt.get();
    String lang = String.valueOf(claims.getOrDefault("lang", "English"));
    String scheme = String.valueOf(claims.getOrDefault("scheme", "Indian Government Schemes"));
    String portal = String.valueOf(claims.getOrDefault("portal", "india.gov.in"));

    URI upstreamUri =
        URI.create(LIVE_WS_ENDPOINT + "?key=" + URLEncoder.encode(apiKey, StandardCharsets.UTF_8));
    StringBuilder textBuffer = new StringBuilder();
    ByteArrayOutputStream binaryBuffer = new ByteArrayOutputStream();

    WebSocket.Listener upstreamListener = new WebSocket.Listener() {
      @Override
      public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
        synchronized (textBuffer) {
          textBuffer.append(data);
          if (last) {
            String payload = textBuffer.toString();
            textBuffer.setLength(0);
            handleUpstreamMessage(browserSession, payload);
          }
        }
        return WebSocket.Listener.super.onText(webSocket, data, last);
      }

      @Override
      public CompletionStage<?> onBinary(WebSocket webSocket, ByteBuffer data, boolean last) {
        // BidiGenerateContent commonly delivers UTF-8 JSON payloads in binary WebSocket frames.
        byte[] bytes = new byte[data.remaining()];
        data.get(bytes);
        synchronized (binaryBuffer) {
          binaryBuffer.writeBytes(bytes);
          if (last) {
            String payload = binaryBuffer.toString(StandardCharsets.UTF_8);
            binaryBuffer.reset();
            handleUpstreamMessage(browserSession, payload);
          }
        }
        return WebSocket.Listener.super.onBinary(webSocket, data, last);
      }

      @Override
      public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
        upstreamSessions.remove(browserSession.getId());
        if (statusCode != WebSocket.NORMAL_CLOSURE && statusCode != 1005) {
          String detail = reason != null && !reason.isBlank() ? ": " + reason : "";
          sendJson(
              browserSession,
              Map.of("type", "error", "message", "Gemini Live closed (" + statusCode + ")" + detail));
        }
        try {
          if (browserSession.isOpen()) {
            browserSession.close(
                statusCode == WebSocket.NORMAL_CLOSURE
                    ? CloseStatus.NORMAL
                    : CloseStatus.SERVER_ERROR);
          }
        } catch (Exception ignored) {
          // ignore close errors
        }
        return CompletableFuture.completedFuture(null);
      }

      @Override
      public void onError(WebSocket webSocket, Throwable error) {
        log.warn("Gemini Live upstream error: {}", error.getMessage());
        upstreamSessions.remove(browserSession.getId());
        sendJson(
            browserSession,
            Map.of(
                "type",
                "error",
                "message",
                "Live voice stream interrupted: "
                    + (error.getMessage() != null ? error.getMessage() : "upstream error")));
        try {
          if (browserSession.isOpen()) {
            browserSession.close(CloseStatus.SERVER_ERROR);
          }
        } catch (Exception ignored) {
          // ignore close errors
        }
      }
    };

    httpClient.newWebSocketBuilder()
        .header("User-Agent", "aistudio-build")
        .buildAsync(upstreamUri, upstreamListener)
        .thenAccept(upstream -> {
          if (!browserSession.isOpen()) {
            upstream.sendClose(WebSocket.NORMAL_CLOSURE, "Browser already closed");
            return;
          }
          upstreamSessions.put(browserSession.getId(), new UpstreamSession(upstream));
          try {
            Map<String, Object> setupPayload = Map.of(
                "setup", Map.of(
                    "model", "models/" + liveModel,
                    "generationConfig", Map.of(
                        "responseModalities", List.of("AUDIO"),
                        "speechConfig", Map.of(
                            "voiceConfig", Map.of(
                                "prebuiltVoiceConfig", Map.of("voiceName", "Kore")))),
                    "inputAudioTranscription", Map.of(),
                    "outputAudioTranscription", Map.of(),
                    "systemInstruction", Map.of(
                        "parts", List.of(Map.of(
                            "text",
                            "You are KaamSetu, an independent AI preparation guide for Indian government schemes. "
                                + "Active scheme: " + scheme + " (" + portal + "). "
                                + "Always speak naturally in " + lang + ". "
                                + "Never ask for Aadhaar, bank account, PAN, or OTPs. "
                                + "Keep spoken answers warm, plain, and concise.")))));
            upstream.sendText(objectMapper.writeValueAsString(setupPayload), true);
          } catch (Exception ex) {
            log.warn("Failed to send Gemini Live setup frame: {}", ex.getMessage());
            sendJson(browserSession, Map.of("type", "error", "message", "Failed to initialize Gemini Live setup."));
            try {
              browserSession.close(CloseStatus.SERVER_ERROR);
            } catch (Exception ignored) {
              // ignore
            }
          }
        })
        .exceptionally(err -> {
          log.warn("Could not connect to Gemini Live: {}", err.getMessage());
          sendJson(browserSession, Map.of("type", "error", "message", "Failed to connect to Gemini Live."));
          try {
            if (browserSession.isOpen()) {
              browserSession.close(CloseStatus.SERVER_ERROR);
            }
          } catch (Exception ignored) {
            // ignore
          }
          return null;
        });
  }

  @Override
  protected void handleTextMessage(WebSocketSession browserSession, TextMessage message) throws Exception {
    UpstreamSession ctx = upstreamSessions.get(browserSession.getId());
    if (ctx == null || !ctx.setupReady.get()) {
      return;
    }
    JsonNode node = objectMapper.readTree(message.getPayload());
    String type = node.path("type").asText("");
    String audioBase64 = node.hasNonNull("audio")
        ? node.get("audio").asText()
        : ("audio".equals(type) && node.hasNonNull("data") ? node.get("data").asText() : null);

    if (audioBase64 != null && !audioBase64.isEmpty()) {
      Map<String, Object> realtimeInput = Map.of(
          "realtimeInput", Map.of(
              "audio", Map.of(
                  "mimeType", "audio/pcm;rate=16000",
                  "data", audioBase64)));
      ctx.upstream.sendText(objectMapper.writeValueAsString(realtimeInput), true);
    } else if ("text".equals(type) && node.hasNonNull("text")) {
      Map<String, Object> realtimeInput = Map.of(
          "realtimeInput", Map.of(
              "text", node.get("text").asText()));
      ctx.upstream.sendText(objectMapper.writeValueAsString(realtimeInput), true);
    }
  }

  @Override
  public void afterConnectionClosed(WebSocketSession browserSession, CloseStatus status) {
    UpstreamSession ctx = upstreamSessions.remove(browserSession.getId());
    if (ctx != null) {
      ctx.upstream.sendClose(WebSocket.NORMAL_CLOSURE, "Client disconnected");
    }
  }

  private void handleUpstreamMessage(WebSocketSession browserSession, String payload) {
    try {
      JsonNode root = objectMapper.readTree(payload);

      if (root.has("error")) {
        String errMsg = root.path("error").path("message").asText("Gemini Live session error.");
        log.warn("Gemini Live upstream error frame: {}", errMsg);
        sendJson(browserSession, Map.of("type", "error", "message", errMsg));
        try {
          if (browserSession.isOpen()) {
            browserSession.close(CloseStatus.SERVER_ERROR);
          }
        } catch (Exception ignored) {
          // ignore
        }
        return;
      }

      if (root.has("setupComplete")) {
        UpstreamSession ctx = upstreamSessions.get(browserSession.getId());
        if (ctx != null && ctx.setupReady.compareAndSet(false, true)) {
          sendJson(browserSession, Map.of("type", "ready", "model", liveModel));
        }
        return;
      }

      JsonNode serverContent = root.path("serverContent");
      if (serverContent.isMissingNode()) {
        return;
      }
      if (serverContent.path("interrupted").asBoolean(false)) {
        sendJson(browserSession, Map.of("type", "interrupted"));
      }
      JsonNode inputTx = serverContent.path("inputTranscription");
      if (inputTx.hasNonNull("text")) {
        sendJson(browserSession, Map.of("type", "input_transcript", "text", inputTx.get("text").asText()));
      }
      JsonNode outputTx = serverContent.path("outputTranscription");
      if (outputTx.hasNonNull("text")) {
        sendJson(browserSession, Map.of("type", "output_transcript", "text", outputTx.get("text").asText()));
      }
      for (JsonNode part : serverContent.path("modelTurn").path("parts")) {
        JsonNode inlineData = part.path("inlineData");
        if (inlineData.hasNonNull("data")) {
          sendJson(browserSession, Map.of(
              "type", "audio",
              "data", inlineData.get("data").asText(),
              "mimeType", inlineData.path("mimeType").asText("audio/pcm;rate=24000")));
        }
      }
      if (serverContent.path("turnComplete").asBoolean(false)) {
        sendJson(browserSession, Map.of("type", "turn_complete"));
      }
    } catch (Exception ex) {
      log.debug("Skipped non-JSON upstream frame: {}", ex.getMessage());
    }
  }

  private void sendJson(WebSocketSession session, Map<String, Object> payload) {
    if (!session.isOpen()) {
      return;
    }
    try {
      synchronized (session) {
        session.sendMessage(new TextMessage(objectMapper.writeValueAsString(payload)));
      }
    } catch (Exception ignored) {
      // ignore closed socket race
    }
  }
}
