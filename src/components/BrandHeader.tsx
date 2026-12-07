import React from "react";
import { View, Text, StyleSheet } from "react-native";

interface BrandHeaderProps {
  primaryColor?: string;
  secondaryColor?: string;
  backgroundColor?: string;
  style?: any;
}

export default function BrandHeader({
  primaryColor = "#1B3A5C",
  secondaryColor = "#1B9AAA",
  backgroundColor = "transparent",
  style,
}: BrandHeaderProps) {
  return (
    <View style={[styles.brandContainer, { backgroundColor }, style]}>
      <Text style={styles.brandText}>
        <Text style={{ color: primaryColor }}>FIX</Text>
        <Text style={{ color: secondaryColor }}>APLEX</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brandContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 6,
    paddingBottom: 4,
    width: "100%",
  },
  brandText: {
    fontFamily: "DemoOsbert-Bold",
    fontSize: 21,
    letterSpacing: 3,
  },
});

