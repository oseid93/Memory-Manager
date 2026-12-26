import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors, { Brand } from "@/constants/colors";

const SUPPRESSED_STORAGE_KEY = "delete_app:recently_deleted_notice_suppressed";

interface NoticeState {
  id: number;
  count: number;
}

interface RecentlyDeletedNoticeContextValue {
  showRecentlyDeletedNotice: (count: number) => void;
}

const RecentlyDeletedNoticeContext =
  createContext<RecentlyDeletedNoticeContextValue>({
    showRecentlyDeletedNotice: () => {},
  });

export function useRecentlyDeletedNotice() {
  return useContext(RecentlyDeletedNoticeContext);
}

export function RecentlyDeletedNoticeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const nextIdRef = useRef(1);
  const suppressedRef = useRef(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(SUPPRESSED_STORAGE_KEY)
      .then((value) => {
        if (active && value === "true") {
          suppressedRef.current = true;
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const showRecentlyDeletedNotice = useCallback((count: number) => {
    if (count <= 0 || suppressedRef.current) return;
    setNotice({ id: nextIdRef.current++, count });
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  const suppressForever = useCallback(() => {
    suppressedRef.current = true;
    setNotice(null);
    AsyncStorage.setItem(SUPPRESSED_STORAGE_KEY, "true").catch(() => {});
  }, []);

  const value = useMemo(
    () => ({ showRecentlyDeletedNotice }),
    [showRecentlyDeletedNotice]
  );

  return (
    <RecentlyDeletedNoticeContext.Provider value={value}>
      {children}
      <RecentlyDeletedModal
        notice={notice}
        onDismiss={dismissNotice}
        onDontShowAgain={suppressForever}
      />
    </RecentlyDeletedNoticeContext.Provider>
  );
}

function RecentlyDeletedModal({
  notice,
  onDismiss,
  onDontShowAgain,
}: {
  notice: NoticeState | null;
  onDismiss: () => void;
  onDontShowAgain: () => void;
}) {
  const handleOpenPhotos = useCallback(async () => {
    if (Platform.OS !== "web") {
      Haptics.selectionAsync();
    }
    onDismiss();

    if (Platform.OS === "ios") {
      try {
        await Linking.openURL("photos-redirect://");
      } catch {
        Alert.alert(
          "Open Photos",
          "Open the Photos app, then go to Utilities → Recently Deleted to permanently free up storage."
        );
      }
      return;
    }

    if (Platform.OS === "android") {
      try {
        await Linking.openURL("content://media/internal/images/media");
      } catch {
        Alert.alert(
          "Open Gallery",
          "Open your Photos or Gallery app and empty the Trash folder to permanently free up storage."
        );
      }
    }
  }, [onDismiss]);

  const handleDontShowAgain = useCallback(() => {
    if (Platform.OS !== "web") {
      Haptics.selectionAsync();
    }
    onDontShowAgain();
  }, [onDontShowAgain]);

  const count = notice?.count ?? 0;
  const itemLabel = count === 1 ? "1 item" : `${count} items`;
  const title = `${itemLabel} moved to Recently Deleted`;
  const body =
    Platform.OS === "android"
      ? "One quick last step: your phone holds onto this space until you empty Trash in Photos."
      : "One quick last step: iPhone holds onto this space until you empty Recently Deleted in Photos.";
  const pathHint =
    Platform.OS === "android"
      ? "Find it under Photos → Trash"
      : "Find it under Photos → Utilities → Recently Deleted";

  return (
    <Modal
      visible={notice !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={onDismiss}
          accessibilityLabel="Close popup"
        />
        <View
          style={styles.card}
          accessibilityViewIsModal
          testID="recently-deleted-banner"
        >
          <Pressable
            onPress={onDismiss}
            hitSlop={10}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close"
            testID="dismiss-recently-deleted-banner"
          >
            <Ionicons name="close" size={20} color={Brand.mutedInk} />
          </Pressable>

          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.iconContainer}>
              <Ionicons
                name="trash-outline"
                size={28}
                color={Colors.primaryDark}
              />
            </View>

            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{body}</Text>

            <View style={styles.pathPill}>
              <Ionicons
                name="folder-open-outline"
                size={15}
                color={Brand.mutedInk}
              />
              <Text style={styles.pathText}>{pathHint}</Text>
            </View>

            <Pressable
              onPress={handleOpenPhotos}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Open Photos app"
              testID="open-photos-from-banner"
            >
              <Text style={styles.primaryButtonText}>Open Photos</Text>
              <Ionicons name="open-outline" size={17} color={Colors.white} />
            </Pressable>

            <Pressable
              onPress={handleDontShowAgain}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.secondaryButtonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Don't show me this again"
              testID="dont-show-recently-deleted-again"
            >
              <Text style={styles.secondaryButtonText}>
                Don't show me this again
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Colors.overlay,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    maxHeight: "85%",
    backgroundColor: Colors.white,
    borderRadius: 24,
    paddingTop: 18,
    paddingHorizontal: 22,
    paddingBottom: 20,
    shadowColor: Brand.ink,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
    elevation: 20,
  },
  closeButton: {
    position: "absolute",
    top: 14,
    right: 14,
    zIndex: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Brand.lavender,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    alignItems: "center",
    paddingTop: 14,
  },
  iconContainer: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: Brand.lavender,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 19,
    lineHeight: 25,
    color: Brand.ink,
    textAlign: "center",
    marginBottom: 8,
    paddingHorizontal: 12,
  },
  body: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 21,
    color: Brand.mutedInk,
    textAlign: "center",
    marginBottom: 16,
  },
  pathPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: Brand.lavenderSurface,
    borderWidth: 1,
    borderColor: Brand.border,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 20,
    width: "100%",
  },
  pathText: {
    flexShrink: 1,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    lineHeight: 17,
    color: Brand.mutedInk,
    textAlign: "center",
  },
  primaryButton: {
    width: "100%",
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: Colors.primaryDark,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryButtonPressed: {
    opacity: 0.88,
  },
  primaryButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    color: Colors.white,
  },
  secondaryButton: {
    marginTop: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  secondaryButtonPressed: {
    opacity: 0.65,
  },
  secondaryButtonText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Brand.placeholder,
    textAlign: "center",
  },
});
