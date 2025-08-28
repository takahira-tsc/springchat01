package com.example.chat;

import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.SdkBytes;
import software.amazon.awssdk.services.bedrockruntime.BedrockRuntimeClient;
import software.amazon.awssdk.services.bedrockruntime.model.InvokeModelWithResponseStreamRequest;
import software.amazon.awssdk.services.bedrockruntime.model.InvokeModelWithResponseStreamResponseHandler;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.PutItemRequest;
import org.json.JSONObject;

import java.time.Instant;
import java.util.Map;
import java.util.HashMap;

@Service
public class ChatService {

    private final BedrockRuntimeClient bedrockClient;
    private final DynamoDbClient dynamoDbClient;
    private final String modelId = "anthropic.claude-v2";
    private final String chatTableName = "ChatHistory"; // As defined in CDK

    public ChatService(BedrockRuntimeClient bedrockClient, DynamoDbClient dynamoDbClient) {
        this.bedrockClient = bedrockClient;
        this.dynamoDbClient = dynamoDbClient;
    }

    public void getStreamingResponse(String prompt, InvokeModelWithResponseStreamResponseHandler handler) {
        String claudePrompt = "Human: " + prompt + "\n\nAssistant:";

        JSONObject jsonBody = new JSONObject();
        jsonBody.put("prompt", claudePrompt);
        jsonBody.put("max_tokens_to_sample", 300);
        jsonBody.put("temperature", 0.9);
        jsonBody.put("top_p", 1);

        SdkBytes body = SdkBytes.fromUtf8String(jsonBody.toString());

        InvokeModelWithResponseStreamRequest request = InvokeModelWithResponseStreamRequest.builder()
                .body(body)
                .modelId(modelId)
                .contentType("application/json")
                .accept("application/json")
                .build();

        bedrockClient.invokeModelWithResponseStream(request, handler);
    }

    public void saveConversation(String sessionId, String userMessage, String aiMessage) {
        long timestamp = Instant.now().toEpochMilli();

        // Save user message
        Map<String, AttributeValue> userItem = new HashMap<>();
        userItem.put("SessionId", AttributeValue.builder().s(sessionId).build());
        userItem.put("MessageId", AttributeValue.builder().s(timestamp + "-user").build());
        userItem.put("Sender", AttributeValue.builder().s("user").build());
        userItem.put("Text", AttributeValue.builder().s(userMessage).build());
        userItem.put("Timestamp", AttributeValue.builder().n(String.valueOf(timestamp)).build());

        PutItemRequest userRequest = PutItemRequest.builder()
                .tableName(chatTableName)
                .item(userItem)
                .build();
        dynamoDbClient.putItem(userRequest);

        // Save AI message
        Map<String, AttributeValue> aiItem = new HashMap<>();
        aiItem.put("SessionId", AttributeValue.builder().s(sessionId).build());
        aiItem.put("MessageId", AttributeValue.builder().s(timestamp + "-ai").build());
        aiItem.put("Sender", AttributeValue.builder().s("ai").build());
        aiItem.put("Text", AttributeValue.builder().s(aiMessage).build());
        aiItem.put("Timestamp", AttributeValue.builder().n(String.valueOf(timestamp)).build());

        PutItemRequest aiRequest = PutItemRequest.builder()
                .tableName(chatTableName)
                .item(aiItem)
                .build();
        dynamoDbClient.putItem(aiRequest);
    }
}
