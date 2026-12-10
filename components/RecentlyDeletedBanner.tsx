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
  Animated,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";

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

const AUTO_DISMISS_MS = 9000;
const HIDDEN_OFFSET = -220;

export function RecentlyDeletedNoticeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const nextIdRef = useRef(1);

  const showRecentlyDeletedNotice = useCallback((count: number) => {
    if (count <= 0) return;
    setNotice({ id: nextIdRef.current++, count });
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  const value = useMemo(
    () => ({ showRecentlyDeletedNotice }),
    [showRecentlyDeletedNotice]
  );

  return (
    <RecentlyDeletedNoticeContext.Provider value={value}>
      {children}
      <RecentlyDeletedBanner notice={notice} onDismiss={dismissNotice} />
    </RecentlyDeletedNoticeContext.Provider>
  );
}

function RecentlyDeletedBanner({
  notice,
  onDismiss,
}: {
  notice: NoticeState | null;
  onDismiss: () => void;
}) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(HIDDEN_OFFSET)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDismissingRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const animateOut = useCallback(() => {
    if (isDismissingRef.current) return;
    isDismissingRef.current = true;
    clearTimer();
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: HIDDEN_OFFSET,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => {
      isDismissingRef.current = false;
      onDismiss();
    });
  }, [clearTimer, onDismiss, opacity, translateY]);

  useEffect(() => {
    if (!notice) return;

    isDismissingRef.current = false;
    clearTimer();
    translateY.setValue(HIDDEN_OFFSET);
    opacity.setValue(0);

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();

    dismissTimerRef.current = setTimeout(() => {
      animateOut();
    }, AUTO_DISMISS_MS);

    return clearTimer;
  }, [notice, animateOut, clearTimer, opacity, translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          gesture.dy < -6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy < 0) {
            translateY.setValue(gesture.dy);
          }
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy < -36 || gesture.vy < -0.5) {
            animateOut();
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: true,
              tension: 70,
              friction: 11,
            }).start();
          }
        },
      }),
    [animateOut, translateY]
  );

  const handleOpenPhotos = useCallback(async () => {
    if (Platform.OS !== "web") {
      Haptics.selectionAsync();
    }
    animateOut();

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
  }, [animateOut]);

  if (!notice) return null;

  const itemLabel = notice.count === 1 ? "1 item" : `${notice.count} items`;
  const title = `${itemLabel} moved to Recently Deleted`;
  const body =
    Platform.OS === "android"
      ? "One quick last step: your phone holds onto this space until you empty Trash in Photos."
      : "One quick last step: iPhone holds onto this space until you empty Recently Deleted in Photos.";

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { paddingTop: Math.max(insets.top, 12) + 6 }]}
    >
      <Animated.View
        {...panResponder.panHandlers}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[
          styles.banner,
          {
            opacity,
            transform: [{ translateY }],
          },
        ]}
        testID="recently-deleted-banner"
      >
        <View style={styles.topRow}>
          <View style={styles.iconBadge}>
            <Ionicons name="trash-outline" size={18} color={Colors.white} />
          </View>
          <View style={styles.copy}>
            <View style={styles.titleRow}>
              <Text style={styles.appTag}>DELETE</Text>
              <Text style={styles.timeTag}>now</Text>
            </View>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{body}</Text>
          </View>
          <Pressable
            onPress={animateOut}
            hitSlop={10}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
            testID="dismiss-recently-deleted-banner"
          >
            <Ionicons name="close" size={16} color="#52637F" />
          </Pressable>
        </View>

        <View style={styles.footerRow}>
          <Text style={styles.hintText}>
            {Platform.OS === "android"
              ? "Find it under Photos → Trash"
              : "Find it under Photos → Utilities → Recently Deleted"}
          </Text>
          <Pressable
            onPress={handleOpenPhotos}
            style={({ pressed }) => [
              styles.openButton,
              pressed && styles.openButtonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Open Photos app"
            testID="open-photos-from-banner"
          >
            <Text style={styles.openButtonText}>Open Photos</Text>
            <Ionicons name="open-outline" size={14} color={Colors.white} />
          </Pressable>
        </View>
        <View style={styles.grabber} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    zIndex: 1000,
    elevation: 30,
  },
  banner: {
    backgroundColor: "rgba(255, 255, 255, 0.98)",
    borderRadius: 22,
    paddingTop: 12,
    paddingHorizontal: 14,
    paddingBottom: 8,
    borderWidth: 1,
    borderColor: "#DCE4EE",
    shadowColor: "#07101F",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 20,
    elevation: 16,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: "#6C3BFF",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  appTag: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 10,
    letterSpacing: 0.6,
    color: "#6A7A95",
  },
  timeTag: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: "#8B9DC3",
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    color: Colors.background,
    lineHeight: 19,
  },
  body: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: "#43536E",
    lineHeight: 18,
    marginTop: 2,
  },
  closeButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#EDF2F7",
    alignItems: "center",
    justifyContent: "center",
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 10,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: "#EDF2F7",
  },
  hintText: {
    flex: 1,
    minWidth: 0,
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    color: "#6A7A95",
  },
  openButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: Colors.primaryDark,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  openButtonPressed: {
    opacity: 0.85,
  },
  openButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: Colors.white,
  },
  grabber: {
    width: 34,
    height: 4,
    borderRadius: 999,
    backgroundColor: "#D6DFEA",
    alignSelf: "center",
    marginTop: 8,
  },
});
