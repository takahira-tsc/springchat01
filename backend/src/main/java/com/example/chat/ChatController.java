package com.example.chat;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import software.amazon.awssdk.core.async.SdkPublisher;
import software.amazon.awssdk.services.bedrockruntime.model.InvokeModelWithResponseStreamResponseHandler;
import software.amazon.awssdk.services.bedrockruntime.model.PayloadPart;
import org.json.JSONObject;

import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

@RestController
@RequestMapping("/api")
public class ChatController {

    private final ChatService chatService;
    private final ExecutorService executor = Executors.newCachedThreadPool();

    public ChatController(ChatService chatService) {
        this.chatService = chatService;
    }

    @PostMapping("/chat")
    public SseEmitter chat(@RequestBody ChatRequest chatRequest) {
        SseEmitter emitter = new SseEmitter(Long.MAX_VALUE);

        // Use a thread-safe container for the full response
        final AtomicReference<String> fullResponse = new AtomicReference<>("");

        InvokeModelWithResponseStreamResponseHandler handler = InvokeModelWithResponseStreamResponseHandler.builder()
            .onEventStream(stream -> stream.subscribe(event -> {
                PayloadPart payloadPart = (PayloadPart) event;
                String chunk = payloadPart.bytes().asUtf8String();

                // The response from Claude is a JSON object containing the completion.
                JSONObject jsonChunk = new JSONObject(chunk);
                String completion = jsonChunk.getString("completion");
                fullResponse.getAndAccumulate(completion, (current, update) -> current + update);

                try {
                    emitter.send(SseEmitter.event().data(completion));
                } catch (IOException e) {
                    emitter.completeWithError(e);
                }
            }))
            .onComplete(() -> {
                // Save the full conversation to DynamoDB
                String sessionId = chatRequest.sessionId() != null ? chatRequest.sessionId() : UUID.randomUUID().toString();
                chatService.saveConversation(sessionId, chatRequest.message(), fullResponse.get());
                emitter.complete();
            })
            .onError(e -> {
                emitter.completeWithError(e);
            })
            .build();

        executor.execute(() -> chatService.getStreamingResponse(chatRequest.message(), handler));

        return emitter;
    }

    // Simple record for the request body
    public record ChatRequest(String message, String sessionId) {}
}
