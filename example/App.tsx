import {
  getAppIcon,
  IconName,
  setAppIcon,
} from "@howincodes/expo-dynamic-app-icon";
import { useState } from "react";
import { Button, Platform, Text, View } from "react-native";

const ICONS: (IconName | null)[] = [
  null,
  "light",
  "dark",
  Platform.OS === "ios" ? "iosOnly" : "androidOnly",
];

export default function App() {
  const [current, setCurrent] = useState<string>("Press a button");
  const [lastResult, setLastResult] = useState<string>("");

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "white",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
      }}
    >
      <Button
        title="Get current icon"
        onPress={async () => setCurrent(await getAppIcon())}
      />
      <Text>Current: {current}</Text>

      {ICONS.map((name) => (
        <Button
          key={name ?? "default"}
          title={`Set ${name ?? "default"}`}
          onPress={async () =>
            setLastResult(String(await setAppIcon(name, true)))
          }
        />
      ))}

      <Button
        title="Set unknown icon (should return false)"
        onPress={async () =>
          setLastResult(String(await setAppIcon("doesNotExist" as IconName)))
        }
      />
      <Text>Last result: {lastResult}</Text>
    </View>
  );
}
