package com.shadow.haushaltsbuch;

import android.webkit.JavascriptInterface;

/**
 * Android-to-WebView bridge for optional local LLM.
 * No model download, network, financial writes, accounts, or banking APIs.
 */
public final class LlmBridge {
    private final MainActivity activity;

    LlmBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public String status() {
        return activity.llmStatus();
    }

    @JavascriptInterface
    public void selectModel() {
        activity.runOnUiThread(activity::chooseLocalModel);
    }

    @JavascriptInterface
    public void ask(String question, String verifiedFacts) {
        activity.runOnUiThread(() -> activity.askLocalModel(question, verifiedFacts));
    }

    @JavascriptInterface
    public void removeModel() {
        activity.runOnUiThread(activity::deleteLocalModel);
    }
}
