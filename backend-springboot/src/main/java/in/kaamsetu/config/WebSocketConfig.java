package in.kaamsetu.config;

import in.kaamsetu.websocket.LiveVoiceWebSocketHandler;
import java.util.Arrays;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

  private final LiveVoiceWebSocketHandler liveVoiceHandler;
  private final String allowedOrigins;

  public WebSocketConfig(
      LiveVoiceWebSocketHandler liveVoiceHandler,
      @Value("${kaamsetu.cors.allowed-origins:http://localhost:3000,http://localhost:3001,http://localhost:5173}")
          String allowedOrigins) {
    this.liveVoiceHandler = liveVoiceHandler;
    this.allowedOrigins = allowedOrigins;
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    java.util.List<String> patterns = new java.util.ArrayList<>(
        Arrays.stream((allowedOrigins == null ? "" : allowedOrigins).split(","))
            .map(String::trim)
            .map(s -> s.replaceAll("/+$", ""))
            .filter(s -> !s.isEmpty() && !"*".equals(s) && (s.startsWith("http://") || s.startsWith("https://")))
            .toList());
    patterns.add("https://*.cloudshell.dev");

    registry.addHandler(liveVoiceHandler, "/ws/live")
        .setAllowedOriginPatterns(patterns.toArray(String[]::new));
  }
}
