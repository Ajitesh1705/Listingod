import { Tabs } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { border, color, space, type } from "@/theme/tokens";

/**
 * Tab labels are set in the care-label register — small, tracked monospace — so
 * the chrome belongs to the same printed-tag system as the content.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: styles.bar,
        tabBarShowLabel: false,
        sceneStyle: { backgroundColor: color.paperSunk },
      }}
    >
      <Tabs.Screen
        name="capture"
        options={{
          title: "Capture",
          tabBarIcon: ({ focused }) => <TabLabel label="Capture" focused={focused} />,
          tabBarAccessibilityLabel: "Capture",
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          title: "Items",
          tabBarIcon: ({ focused }) => <TabLabel label="Items" focused={focused} />,
          tabBarAccessibilityLabel: "Items",
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ focused }) => <TabLabel label="Settings" focused={focused} />,
          tabBarAccessibilityLabel: "Settings",
        }}
      />
    </Tabs>
  );
}

function TabLabel({ label, focused }: { label: string; focused: boolean }) {
  return (
    <View style={styles.tab}>
      <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>
        {label}
      </Text>
      <View style={[styles.underline, focused && styles.underlineActive]} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: color.paper,
    borderTopWidth: border.hairline,
    borderTopColor: color.line,
    height: 68,
    paddingTop: space.md,
  },
  tab: { alignItems: "center", gap: 5, width: 84 },
  tabLabel: { ...type.label, color: color.inkFaint },
  tabLabelActive: { color: color.ink },
  underline: { height: 2, width: 18, backgroundColor: "transparent" },
  underlineActive: { backgroundColor: color.accent },
});
