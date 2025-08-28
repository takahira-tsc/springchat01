package com.example.chat;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class TestController {

    @GetMapping("/me")
    public Map<String, String> getUserInfo(Authentication authentication) {
        if (authentication == null) {
            return Map.of("error", "User not authenticated");
        }
        return Map.of("username", authentication.getName());
    }
}
