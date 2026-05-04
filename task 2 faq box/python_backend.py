import json
import math
import re
from collections import Counter

# Sample FAQ Dataset (20 pairs)
faq_data = [
    {"question": "How long does shipping take?", "answer": "Standard shipping usually takes 3-5 business days."},
    {"question": "Do you ship internationally?", "answer": "Yes, we ship to over 50 countries worldwide."},
    {"question": "What is your return policy?", "answer": "We offer a 30-day return policy for most items."},
    {"question": "How do I start a return?", "answer": "Log in to your account and click 'Return Item' in Order History."},
    {"question": "What payment methods do you accept?", "answer": "Credit cards, PayPal, and Apple Pay."},
    {"question": "Is my payment information secure?", "answer": "Yes, we use industry-standard SSL encryption."},
    {"question": "How do I reset my password?", "answer": "Click 'Forgot Password' on the login page."},
    {"question": "Can I change my order after it's been placed?", "answer": "Only within 1 hour of placement."},
    {"question": "How can I track my order?", "answer": "Check the tracking link in your shipping confirmation email."},
    {"question": "What should I do if my package is lost?", "answer": "Contact support within 48 hours of expected delivery."},
    {"question": "Are your products eco-friendly?", "answer": "80% of our products use sustainable materials."},
    {"question": "Do you offer gift wrapping?", "answer": "Yes, available for a small fee at checkout."},
    {"question": "How do I delete my account?", "answer": "Email privacy@example.com with your request."},
    {"question": "Do you offer installment plans?", "answer": "Yes, via Klarna and Afterpay for orders over $50."},
    {"question": "Can I return an item bought on sale?", "answer": "Regular sale items yes, final sale items no."},
    {"question": "Do you ship to P.O. Boxes?", "answer": "Yes, via standard shipping only."},
    {"question": "How do I find my size?", "answer": "Check the size guide on the product page."},
    {"question": "Where can I see my order history?", "answer": "In the 'My Account' section."},
    {"question": "Why was my credit card declined?", "answer": "Check billing address or contact your bank."},
    {"question": "How do I contact customer support?", "answer": "Live chat, email, or call 1-800-555-0199."}
]

# Simple NLP Preprocessing
def preprocess(text):
    # Lowercasing
    text = text.lower()
    # Tokenization (simple regex)
    tokens = re.findall(r'\w+', text)
    # Stopwords (basic list)
    stopwords = {"the", "is", "at", "which", "on", "a", "an", "do", "how", "what", "my", "your", "to", "in", "for", "with"}
    tokens = [t for t in tokens if t not in stopwords]
    return tokens

# TF-IDF Vectorization & Cosine Similarity
def get_cosine_similarity(vec1, vec2):
    intersection = set(vec1.keys()) & set(vec2.keys())
    numerator = sum([vec1[x] * vec2[x] for x in intersection])

    sum1 = sum([vec1[x]**2 for x in vec1.keys()])
    sum2 = sum([vec2[x]**2 for x in vec2.keys()])
    denominator = math.sqrt(sum1) * math.sqrt(sum2)

    if not denominator:
        return 0.0
    else:
        return float(numerator) / denominator

def text_to_vector(text):
    words = preprocess(text)
    return Counter(words)

# Chatbot Logic
def get_best_match(user_query):
    user_vec = text_to_vector(user_query)
    best_score = 0
    best_match = None

    for faq in faq_data:
        faq_vec = text_to_vector(faq["question"])
        score = get_cosine_similarity(user_vec, faq_vec)
        if score > best_score:
            best_score = score
            best_match = faq

    if best_score < 0.3: # Threshold
        return "Sorry, I couldn't find a relevant answer.", 0
    
    return best_match["answer"], best_score

# Example Usage
if __name__ == "__main__":
    print("FAQ Chatbot (Python Logic Demo)")
    while True:
        user_input = input("You: ")
        if user_input.lower() in ["exit", "quit"]: break
        answer, score = get_best_match(user_input)
        print(f"Bot: {answer} (Score: {score:.2f})")
