export interface ChatMessage {
  role: "user" | "assistant";
  content: string | null;
  score?: number;
  matchedQuestion?: string;
  category?: string;
}

export async function getChatResponse(userQuestion: string): Promise<ChatMessage> {
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userQuestion }),
    });

    if (!response.ok) {
      throw new Error(`STATUS:${response.status}`);
    }

    return await response.json();
  } catch (error: any) {
    console.error("Chat Service Error:", error);
    
    let errorType = "GENERIC_ERROR";
    let message = "I'm having a bit of trouble reaching my knowledge base right now. 📡";

    if (error.message?.includes("STATUS:429")) {
      errorType = "RATE_LIMIT_ERROR";
      message = "You've exceeded the inquiry limit. ⏳";
    } else if (error.message?.includes("STATUS:5")) {
      errorType = "SERVER_DOWNTIME_ERROR";
      message = "Our support server is currently under high traffic. 🏢";
    } else if (error.message === "Failed to fetch") {
      errorType = "NETWORK_OFFLINE_ERROR";
      message = "Your device appears to be offline. 🌐";
    }
    
    return {
      role: "assistant",
      content: `ERROR_TYPE:${errorType}\n\n${message}\n\nThis is usually a temporary issue. Please try your request again in a moment.`
    };
  }
}
