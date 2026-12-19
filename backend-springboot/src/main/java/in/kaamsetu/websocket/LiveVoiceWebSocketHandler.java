package in.kaamsetu.websocket;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.kaamsetu.service.VoiceSessionTokenService;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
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

  private final VoiceSessionTokenService tokenService;
  private final ObjectMapper objectMapper;
  private final String apiKey;
  private final String liveModel;
  private final HttpClient httpClient = HttpClient.newHttpClient();
  private final ConcurrentHashMap<String, WebSocket> upstreamSessions = new ConcurrentHashMap<>();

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

    URI upstreamUri = URI.create(LIVE_WS_ENDPOINT + "?key=" + apiKey);
    StringBuilder frameBuffer = new StringBuilder();

    WebSocket.Listener upstreamListener = new WebSocket.Listener() {
      @Override
      public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
        frameBuffer.append(data);
        if (last) {
          String payload = frameBuffer.toString();
          frameBuffer.setLength(0);
          handleUpstreamMessage(browserSession, payload);
        }
        return WebSocket.Listener.super.onText(webSocket, data, last);
      }

      @Override
      public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
        upstreamSessions.remove(browserSession.getId());
        try {
          if (browserSession.isOpen()) {
            browserSession.close();
          }
        } catch (Exception ignored) {
          // ignore close errors
        }
        return CompletableFuture.completedFuture(null);
      }

      @Override
      public void onError(WebSocket webSocket, Throwable error) {
        log.warn("Gemini Live upstream error: {}", error.getMessage());
        sendJson(browserSession, Map.of("type", "error", "message", "Live voice stream interrupted."));
      }
    };

    httpClient.newWebSocketBuilder()
        .buildAsync(upstreamUri, upstreamListener)
        .thenAccept(upstream -> {
          upstreamSessions.put(browserSession.getId(), upstream);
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
            sendJson(browserSession, Map.of("type", "ready", "model", liveModel));
          } catch (Exception ex) {
            log.warn("Failed to send Gemini Live setup frame: {}", ex.getMessage());
          }
        })
        .exceptionally(err -> {
          log.warn("Could not connect to Gemini Live: {}", err.getMessage());
          sendJson(browserSession, Map.of("type", "error", "message", "Failed to connect to Gemini Live."));
          return null;
        });
  }

  @Override
  protected void handleTextMessage(WebSocketSession browserSession, TextMessage message) throws Exception {
    WebSocket upstream = upstreamSessions.get(browserSession.getId());
    if (upstream == null) {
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
              "mediaChunks", List.of(Map.of(
                  "mimeType", "audio/pcm;rate=16000",
                  "data", audioBase64))));
      upstream.sendText(objectMapper.writeValueAsString(realtimeInput), true);
    } else if ("text".equals(type) && node.hasNonNull("text")) {
      Map<String, Object> clientContent = Map.of(
          "clientContent", Map.of(
              "turns", List.of(Map.of(
                  "role", "user",
                  "parts", List.of(Map.of("text", node.get("text").asText())))),
              "turnComplete", true));
      upstream.sendText(objectMapper.writeValueAsString(clientContent), true);
    }
  }

  @Override
  public void afterConnectionClosed(WebSocketSession browserSession, CloseStatus status) {
    WebSocket upstream = upstreamSessions.remove(browserSession.getId());
    if (upstream != null) {
      upstream.sendClose(WebSocket.NORMAL_CLOSURE, "Client disconnected");
    }
  }

  private void handleUpstreamMessage(WebSocketSession browserSession, String payload) {
    try {
      JsonNode root = objectMapper.readTree(payload);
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
