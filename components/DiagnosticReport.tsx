import React, { useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import Constants from "expo-constants";
import Colors from "@/constants/colors";
import { createErrorReport } from "@/lib/error-report";

type Props = {
  visible: boolean;
  onClose: () => void;
  error?: unknown;
  componentStack?: string | null;
  event?: "interface_error" | "gallery_load_failed";
};

export function DiagnosticReport({ visible, onClose, error, componentStack, event }: Props) {
  const [shareFailed, setShareFailed] = useState(false);
  const sharing = useRef(false);
  const report = createErrorReport(error, {
    appVersion: Constants.expoConfig?.version,
    platform: Platform.OS,
    osVersion: Platform.Version,
  }, componentStack, event);

  async function share() {
    if (sharing.current) return;
    sharing.current = true;
    setShareFailed(false);
    try {
      await Share.share({ message: report });
    } catch {
      setShareFailed(true);
    } finally {
      sharing.current = false;
    }
  }

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.card}>
          <ScrollView>
            <Text accessibilityRole="header" style={styles.title}>Diagnostic report</Text>
            <Text style={styles.text} selectable>{report}</Text>
            <Text style={styles.text}>No photos, videos, file paths or raw errors are included. Nothing is sent automatically.</Text>
            {shareFailed && <Text accessibilityLiveRegion="polite" style={styles.text}>Sharing isn’t available. You can select and copy the report above.</Text>}
          </ScrollView>
          {Platform.OS !== "web" && (
            <Pressable accessibilityRole="button" onPress={share} style={styles.action}>
              <Text style={styles.actionText}>Share diagnostic report</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.action}>
            <Text style={styles.actionText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#000A" },
  card: { maxHeight: "80%", backgroundColor: Colors.background, padding: 20, borderRadius: 16, alignSelf: "center", width: "100%", maxWidth: 500 },
  title: { color: Colors.text, fontWeight: "700", fontSize: 20, marginBottom: 12 },
  text: { color: Colors.text, marginBottom: 12, lineHeight: 21 },
  action: { padding: 12 },
  actionText: { color: Colors.primary, fontWeight: "600", textAlign: "center" },
});
