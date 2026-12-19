package in.kaamsetu.config;

import in.kaamsetu.websocket.LiveVoiceWebSocketHandler;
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
      @Value("${kaamsetu.cors.allowed-origins:*}") String allowedOrigins) {
    this.liveVoiceHandler = liveVoiceHandler;
    this.allowedOrigins = allowedOrigins;
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    String[] origins = allowedOrigins == null || allowedOrigins.isBlank()
        ? new String[] {"*"}
        : allowedOrigins.split("\\s*,\\s*");
    registry.addHandler(liveVoiceHandler, "/ws/live")
        .setAllowedOriginPatterns(origins);
  }
}
