import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { apiRequest } from "@/lib/query-client";
import { trackEvent } from "@/lib/analytics";

type FeedbackCategory = "issue" | "feedback";

// Sampled from the App Store screenshots.
const Brand = {
  purple: "#4A13D6",
  ink: "#17083F",
  mutedInk: "#473C68",
  lavender: "#F1ECFF",
  lavenderSurface: "#F7F4FF",
  border: "#DED4F6",
  placeholder: "#7D739C",
};

interface FeedbackModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function FeedbackModal({ visible, onClose }: FeedbackModalProps) {
  const [category, setCategory] = useState<FeedbackCategory>("feedback");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const resetForm = () => {
    setCategory("feedback");
    setMessage("");
    setSubmitting(false);
    setSubmitted(false);
    setSubmitError("");
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async () => {
    const trimmedMessage = message.trim();
    if (!trimmedMessage || submitting) return;

    setSubmitting(true);
    setSubmitError("");
    try {
      await apiRequest("POST", "/api/feedback", {
        category,
        message: trimmedMessage,
      });
      setSubmitted(true);
      setMessage("");
       trackEvent("feedback_submitted", { category, outcome: "success" });
    } catch {
      setSubmitError("Your response could not be sent. Please check your connection and try again.");
      setSubmitting(false);
       trackEvent("feedback_submitted", { category, outcome: "failure" });
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable style={styles.backdrop} onPress={handleClose} />
        <View style={styles.modalCard}>
          {submitted ? (
            <View style={styles.successState}>
              <View style={styles.successIcon}>
                <Ionicons name="checkmark" size={28} color={Colors.white} />
              </View>
              <Text style={styles.title}>Thank you</Text>
              <Text style={styles.bodyText}>Your response has been sent.</Text>
              <Pressable style={styles.primaryButton} onPress={handleClose}>
                <Text style={styles.primaryButtonText}>Done</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.header}>
                <View>
                  <Text style={styles.title}>Share your thoughts</Text>
                  <Text style={styles.subtitle}>Help us make Storage Cleaner better.</Text>
                </View>
                <Pressable
                  onPress={handleClose}
                  style={styles.closeButton}
                  accessibilityRole="button"
                  accessibilityLabel="Close feedback"
                  hitSlop={8}
                >
                  <Ionicons name="close" size={22} color={Brand.ink} />
                </Pressable>
              </View>

              <Text style={styles.fieldLabel}>What would you like to send?</Text>
              <View style={styles.categoryRow}>
                <CategoryButton
                  label="Report an issue"
                  icon="warning-outline"
                  selected={category === "issue"}
                  onPress={() => setCategory("issue")}
                />
                <CategoryButton
                  label="Send feedback"
                  icon="chatbubble-ellipses-outline"
                  selected={category === "feedback"}
                  onPress={() => setCategory("feedback")}
                />
              </View>

              <Text style={styles.fieldLabel}>Your message</Text>
              <TextInput
                value={message}
                onChangeText={setMessage}
                placeholder={category === "issue" ? "Tell us what went wrong..." : "Tell us what you think..."}
                placeholderTextColor={Brand.placeholder}
                multiline
                maxLength={2000}
                textAlignVertical="top"
                style={styles.input}
                accessibilityLabel="Feedback message"
              />
              <Text style={styles.characterCount}>{message.length}/2000</Text>

              {submitError ? (
                <View style={styles.errorMessage}>
                  <Ionicons name="alert-circle-outline" size={16} color={Colors.danger} />
                  <Text style={styles.errorMessageText}>{submitError}</Text>
                </View>
              ) : null}

              <Pressable
                style={[styles.primaryButton, (!message.trim() || submitting) && styles.disabledButton]}
                onPress={handleSubmit}
                disabled={!message.trim() || submitting}
              >
                {submitting ? (
                  <ActivityIndicator color={Colors.white} />
                ) : (
                  <>
                    <Ionicons name="paper-plane-outline" size={17} color={Colors.white} />
                    <Text style={styles.primaryButtonText}>Submit</Text>
                  </>
                )}
              </Pressable>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function CategoryButton({
  label,
  icon,
  selected,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.categoryButton, selected && styles.categoryButtonSelected]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
    >
      <Ionicons name={icon} size={17} color={selected ? Brand.purple : Brand.mutedInk} />
      <Text style={[styles.categoryText, selected && styles.categoryTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(23, 8, 63, 0.62)",
  },
  modalCard: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 28,
    maxHeight: "88%",
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Brand.lavender,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 21,
    color: Brand.ink,
  },
  subtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Brand.mutedInk,
    marginTop: 4,
  },
  fieldLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: Brand.ink,
    marginBottom: 8,
  },
  categoryRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 18,
  },
  categoryButton: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: Brand.border,
    borderRadius: 12,
    backgroundColor: Brand.lavenderSurface,
  },
  categoryButtonSelected: {
    backgroundColor: Brand.lavender,
    borderColor: Brand.purple,
  },
  categoryText: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: Brand.mutedInk,
  },
  categoryTextSelected: {
    color: Brand.purple,
  },
  input: {
    minHeight: 132,
    borderWidth: 1,
    borderColor: Brand.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    lineHeight: 21,
    color: Brand.ink,
    backgroundColor: Brand.lavenderSurface,
  },
  characterCount: {
    alignSelf: "flex-end",
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Brand.placeholder,
    marginTop: 5,
    marginBottom: 12,
  },
  errorMessage: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "rgba(255, 71, 87, 0.08)",
    marginBottom: 12,
  },
  errorMessageText: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    color: "#9A2835",
  },
  primaryButton: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: Brand.purple,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  disabledButton: {
    opacity: 0.45,
  },
  primaryButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    color: Colors.white,
  },
  successState: {
    alignItems: "center",
    paddingVertical: 24,
  },
  successIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: Brand.purple,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  bodyText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 21,
    color: Brand.mutedInk,
    textAlign: "center",
    marginTop: 5,
  },
});