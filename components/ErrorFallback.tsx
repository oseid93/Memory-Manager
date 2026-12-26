import React, { useEffect, useState } from "react";
import { reloadAppAsync } from "expo";
import * as SplashScreen from "expo-splash-screen";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { DiagnosticReport } from "@/components/DiagnosticReport";
import Colors from "@/constants/colors";

export type ErrorFallbackProps = {
  error: Error;
  componentStack?: string | null;
  resetError: () => void;
};

export function ErrorFallback({ error, componentStack, resetError }: ErrorFallbackProps) {
  const [showReport, setShowReport] = useState(false);
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});
  }, []);

  async function restart() {
    try {
      await reloadAppAsync();
    } catch {
      resetError();
    }
  }

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>Something went wrong</Text>
      <Text style={styles.message}>Please reload the app to continue.</Text>
      <Pressable accessibilityRole="button" onPress={restart} style={styles.button}>
        <Text style={styles.buttonText}>Try again</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => setShowReport(true)} style={styles.button}>
        <Text style={styles.buttonText}>View diagnostic report</Text>
      </Pressable>
      <DiagnosticReport visible={showReport} onClose={() => setShowReport(false)} error={error} componentStack={componentStack} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", gap: 16, padding: 24, backgroundColor: Colors.background },
  title: { color: Colors.text, fontSize: 28, fontWeight: "700", textAlign: "center" },
  message: { color: Colors.text, fontSize: 16, textAlign: "center" },
  button: { borderRadius: 8, paddingHorizontal: 18, paddingVertical: 12 },
  buttonText: { color: Colors.primary, fontWeight: "700" },
});
