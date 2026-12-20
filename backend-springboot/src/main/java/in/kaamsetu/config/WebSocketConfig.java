package in.kaamsetu.config;

import in.kaamsetu.websocket.LiveVoiceWebSocketHandler;
import java.util.Arrays;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

  private final LiveVoiceWebSocketHandler liveVoiceHandler;
  private final String allowedOrigins;
  private final String appUrl;

  public WebSocketConfig(
      LiveVoiceWebSocketHandler liveVoiceHandler,
      @Value("${kaamsetu.cors.allowed-origins:http://localhost:3000,http://localhost:3001,http://localhost:5173}")
          String allowedOrigins,
      @Value("${APP_URL:}") String appUrl) {
    this.liveVoiceHandler = liveVoiceHandler;
    this.allowedOrigins = allowedOrigins;
    this.appUrl = appUrl == null ? "" : appUrl.trim().replaceAll("/+$", "");
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    java.util.List<String> patterns = new java.util.ArrayList<>(
        Arrays.stream((allowedOrigins == null ? "" : allowedOrigins).split(","))
            .map(String::trim)
            .map(s -> s.replaceAll("/+$", ""))
            .filter(s -> !s.isEmpty() && !"*".equals(s) && (s.startsWith("http://") || s.startsWith("https://")))
            .toList());
    if (!appUrl.isEmpty() && !"*".equals(appUrl) && (appUrl.startsWith("http://") || appUrl.startsWith("https://"))) {
      patterns.add(appUrl);
    }
    patterns.add("https://*.cloudshell.dev");
    patterns.add("https://ais-dev-*.run.app");
    patterns.add("https://ais-pre-*.run.app");

    registry.addHandler(liveVoiceHandler, "/ws/live")
        .setAllowedOriginPatterns(patterns.toArray(String[]::new));
  }

  /**
   * Tomcat's default WebSocket text/binary buffer is 8,192 bytes, which rejects
   * standard 16kHz PCM audio chunks (~11 KB base64) with CloseStatus 1009 (Message Too Big).
   * Increase to 1 MB so bidirectional live voice streaming never drops frames.
   */
  @Bean
  public ServletServerContainerFactoryBean createWebSocketContainer() {
    ServletServerContainerFactoryBean container = new ServletServerContainerFactoryBean();
    container.setMaxTextMessageBufferSize(1024 * 1024);
    container.setMaxBinaryMessageBufferSize(1024 * 1024);
    container.setMaxSessionIdleTimeout(300_000L);
    return container;
  }
}
