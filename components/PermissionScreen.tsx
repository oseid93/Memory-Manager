import React from "react";
import { View, StyleSheet, Text, Pressable, Platform, Linking } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors, { Brand } from "@/constants/colors";

interface PermissionScreenProps {
  onRequestPermission: () => void;
  isDenied: boolean;
  canAskAgain: boolean;
}

export default function PermissionScreen({
  onRequestPermission,
  isDenied,
  canAskAgain,
}: PermissionScreenProps) {
  const insets = useSafeAreaInsets();

  const openSettings = () => {
    if (Platform.OS !== "web") {
      try {
        Linking.openSettings();
      } catch {}
    }
  };

  const showSettingsButton = isDenied && !canAskAgain && Platform.OS !== "web";

  return (
    <View style={[styles.container, { paddingTop: insets.top + (Platform.OS === "web" ? 67 : 0) }]}>
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Ionicons name="images" size={48} color={Colors.primary} />
        </View>

        <Text style={styles.title}>Access Your Media</Text>
        <Text style={styles.description}>
          {showSettingsButton
            ? "Media access was denied. Please enable it in your device settings to view and manage your photos and videos."
            : "Grant access to your photo library to view your photos and videos, see how much storage they use, and delete ones you no longer need."}
        </Text>

        {showSettingsButton ? (
          <Pressable
            onPress={openSettings}
            style={({ pressed }) => [
              styles.button,
              pressed && styles.buttonPressed,
            ]}
            testID="open-settings"
          >
            <Ionicons name="settings-outline" size={20} color={Colors.white} />
            <Text style={styles.buttonText}>Open Settings</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={onRequestPermission}
            style={({ pressed }) => [
              styles.button,
              pressed && styles.buttonPressed,
            ]}
            testID="grant-permission"
          >
            <Ionicons name="shield-checkmark" size={20} color={Colors.white} />
            <Text style={styles.buttonText}>Grant Access</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  content: {
    alignItems: "center",
  },
  iconContainer: {
    width: 96,
    height: 96,
    borderRadius: 24,
    backgroundColor: Brand.lavender,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 24,
    color: Colors.text,
    textAlign: "center",
    marginBottom: 12,
  },
  description: {
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 32,
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.primary,
    paddingHorizontal: 28,
    paddingVertical: 16,
    borderRadius: 14,
    gap: 8,
    minWidth: 200,
  },
  buttonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  buttonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: Colors.white,
  },
});
