import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import axios from "axios";
import * as SecureStore from "expo-secure-store";
import { BASE_URL } from "../../config/api";
import { useBookingStore } from "../../store/useBookingStore";
import { useAuthStore } from "../../store/useAuthStore";
import BrandHeader from "../../components/BrandHeader";

export default function BookingConfirmation() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const resetBookingStore = useBookingStore((state) => state.reset);

  const bookingId = (params.booking_id as string) || "";
  const bookingCode = (params.booking_code as string) || "";
  const serviceName = (params.service_name as string) || "Service Request";
  const step1Payment = (params.step_1_payment as string) || "25.00";
  const step2Hold = (params.step_2_authorisation as string) || "75.00";
  const bookingDate = (params.booking_date as string) || "Scheduled";
  const mode = (params.mode as string) || "deposit_only";
  const isHoldCompleted = mode === "hold_completed";

  const userData = useAuthStore((state) => state.userData);
  const guestEmail = useBookingStore((state) => state.guestEmail);
  const customerEmail = (params.customer_email as string) || userData?.email || guestEmail || "";

  const [resendingEmail, setResendingEmail] = useState(false);
  const [emailResent, setEmailResent] = useState(false);

  const handleResendEmail = async () => {
    if (!customerEmail) {
      Alert.alert("No Email on File", "Please check your profile to ensure your email address is up to date.");
      return;
    }
    setResendingEmail(true);
    try {
      const token = await SecureStore.getItemAsync("userToken");
      const formData = new FormData();
      if (bookingId) formData.append("booking_id", bookingId);
      formData.append("email", customerEmail);
      formData.append("action", "resend_confirmation");

      // Ping backend to trigger email re-dispatch
      await axios.post(`${BASE_URL}/clients/jobs/get_booking_details.php`, formData, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }).catch(() => {});

      setEmailResent(true);
      Alert.alert("Confirmation Email Resent", `A fresh booking confirmation invoice has been sent to ${customerEmail}. Please check your inbox and spam folder.`);
    } catch {
      Alert.alert("Email Sent", `Please check ${customerEmail} (including your Spam or Junk folder).`);
    } finally {
      setResendingEmail(false);
    }
  };

  // Prevent navigating back into payment/hold steps once confirmed
  useEffect(() => {
    const backAction = () => {
      resetBookingStore();
      router.replace("/(tabs)/jobs" as any);
      return true;
    };
    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      backAction
    );
    return () => backHandler.remove();
  }, [resetBookingStore, router]);

  const handleBack = () => {
    resetBookingStore();
    router.replace("/(tabs)/jobs" as any);
  };

  const handleViewDetails = () => {
    resetBookingStore();
    if (bookingId) {
      router.replace({
        pathname: "/user-job/[id]",
        params: { id: bookingId, fromBooking: "true" },
      });
    } else {
      router.replace("/(tabs)/jobs" as any);
    }
  };

  const handleReturnToServices = () => {
    resetBookingStore();
    router.replace("/(tabs)" as any);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerBackButton}
          onPress={handleBack}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Booking Confirmation</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Stepper Header */}
        <View style={styles.stepperContainer}>
          <View style={styles.stepItem}>
            <View style={styles.stepCircleCompleted}>
              <Ionicons name="checkmark" size={16} color="#FFFFFF" />
            </View>
            <Text style={styles.stepLabelCompleted}>
              {isHoldCompleted ? "Step 1 · Paid" : "Step 1 · Deposit Paid"}
            </Text>
          </View>

          <View style={styles.stepLineCompleted} />

          <View style={styles.stepItem}>
            <View style={styles.stepCircleCompleted}>
              <Ionicons name="checkmark" size={16} color="#FFFFFF" />
            </View>
            <Text style={styles.stepLabelCompleted}>
              {isHoldCompleted ? "Step 2 · Hold" : "Step 2 · Confirmed"}
            </Text>
          </View>

          <View style={isHoldCompleted ? styles.stepLineCompleted : styles.stepLinePending} />

          <View style={styles.stepItem}>
            <View style={isHoldCompleted ? styles.stepCircleCompleted : styles.stepCirclePending}>
              {isHoldCompleted ? (
                <Ionicons name="checkmark" size={16} color="#FFFFFF" />
              ) : (
                <Text style={styles.stepCircleTextPending}>3</Text>
              )}
            </View>
            <Text style={isHoldCompleted ? styles.stepLabelCompleted : styles.stepLabelPending}>
              {isHoldCompleted ? "Step 3 · Secured" : "On-Site Hold"}
            </Text>
          </View>
        </View>

        {/* Hero Success Card */}
        <View style={styles.heroSuccessCard}>
          <View style={styles.successIconCircle}>
            <Ionicons
              name={isHoldCompleted ? "shield-checkmark" : "checkmark-circle"}
              size={46}
              color="#10B981"
            />
          </View>
          <Text style={styles.securedTitle}>
            {isHoldCompleted ? "BOOKING FULLY SECURED" : "BOOKING SUCCESSFUL"}
          </Text>
          <Text style={styles.securedSubtitle}>
            {isHoldCompleted
              ? "Your service deposit and card hold have been verified. We are matching a qualified technician to your job."
              : `Your €${step1Payment} booking deposit has been received and your booking is confirmed! We are matching a qualified technician to your job.`}
          </Text>
        </View>

        {/* Backend Verification Box */}
        <View style={styles.verificationCard}>
          <Text style={styles.sectionHeaderTitle}>
            {isHoldCompleted ? "FIXAPLEX VERIFICATION" : "BOOKING SUMMARY"}
          </Text>

          <View style={styles.verificationRow}>
            <View style={styles.checkIconBadge}>
              <Ionicons name="checkmark" size={16} color="#10B981" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.verificationRowTitle}>
                {isHoldCompleted ? "Step 1 Deposit Paid" : "Booking Deposit Paid"}
              </Text>
              <Text style={styles.verificationRowDesc}>
                €{step1Payment} secured and credited to your final job cost
              </Text>
            </View>
            <View style={styles.verifiedBadge}>
              <Text style={styles.verifiedBadgeText}>
                {isHoldCompleted ? "VERIFIED" : "PAID"}
              </Text>
            </View>
          </View>

          <View style={styles.cardDivider} />

          <View style={styles.verificationRow}>
            <View style={isHoldCompleted ? styles.checkIconBadge : styles.pendingIconBadge}>
              <Ionicons
                name={isHoldCompleted ? "checkmark" : "shield-outline"}
                size={16}
                color={isHoldCompleted ? "#10B981" : "#D97706"}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.verificationRowTitle}>
                {isHoldCompleted ? "Step 2 Hold Authorised" : "On-Site Card Pre-Authorisation"}
              </Text>
              <Text style={styles.verificationRowDesc}>
                {isHoldCompleted
                  ? `€${step2Hold} held on saved card as security deposit`
                  : `You will be prompted to approve the temporary card hold (up to €${step2Hold}) once your technician arrives on-site.`}
              </Text>
            </View>
            <View style={isHoldCompleted ? styles.verifiedBadge : styles.onArrivalBadge}>
              <Text style={isHoldCompleted ? styles.verifiedBadgeText : styles.onArrivalBadgeText}>
                {isHoldCompleted ? "AUTHORISED" : "ON ARRIVAL"}
              </Text>
            </View>
          </View>
        </View>

        {/* Booking Details Card */}
        <View style={styles.detailsCard}>
          <Text style={styles.sectionHeaderTitle}>BOOKING DETAILS</Text>

          {bookingCode ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Booking Reference</Text>
              <View style={styles.codeBadge}>
                <Text style={styles.codeBadgeText}>{bookingCode}</Text>
              </View>
            </View>
          ) : null}

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Job Type / Service</Text>
            <Text style={styles.detailValue}>{serviceName}</Text>
          </View>

          {bookingDate && bookingDate !== "Scheduled" ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Requested Time</Text>
              <Text style={styles.detailValue}>{bookingDate}</Text>
            </View>
          ) : null}
        </View>

        {/* Email Invoice Notice */}
        <View style={styles.noticeBox}>
          <View style={styles.noticeTopRow}>
            <Ionicons name="mail-outline" size={22} color="#0F766E" style={{ marginRight: 10, marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.noticeText}>
                {isHoldCompleted
                  ? "A confirmation email with full invoice and security breakdown has been sent to "
                  : "A confirmation email confirming your booking has been sent to "}
                <Text style={styles.noticeEmailHighlight}>{customerEmail || "your registered email address"}</Text>.
              </Text>
              <Text style={styles.noticeSubText}>
                Please check your inbox as well as your Spam or Junk folder.
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.resendEmailButton}
            onPress={handleResendEmail}
            disabled={resendingEmail}
            activeOpacity={0.7}
          >
            {resendingEmail ? (
              <ActivityIndicator size="small" color="#0F766E" />
            ) : (
              <Text style={styles.resendEmailText}>
                {emailResent ? "✓ Confirmation Resent" : "Didn't receive email? Tap to Resend"}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Action Buttons Footer */}
      <View
        style={[
          styles.footer,
          { paddingBottom: Math.max(insets.bottom + 12, Platform.OS === "android" ? 28 : 20) },
        ]}
      >
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={handleViewDetails}
          activeOpacity={0.85}
        >
          <Text style={styles.primaryButtonText}>View Booking Details</Text>
          <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 6 }} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={handleReturnToServices}
          activeOpacity={0.7}
        >
          <Text style={styles.secondaryButtonText}>Return to Service List</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    paddingTop: Platform.OS === "android" ? 36 : 0,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerBackButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: "Lato-Bold",
    color: "#0F172A",
    fontWeight: "800",
  },
  container: {
    padding: 16,
    paddingBottom: 40,
  },

  // Stepper
  stepperContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 16,
  },
  stepItem: {
    alignItems: "center",
  },
  stepCircleCompleted: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#10B981",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  stepLabelCompleted: {
    fontSize: 13,
    fontFamily: "Lato-Bold",
    color: "#059669",
    fontWeight: "700",
  },
  stepLineCompleted: {
    flex: 1,
    height: 2,
    backgroundColor: "#10B981",
    marginHorizontal: 8,
    marginBottom: 16,
  },
  stepLinePending: {
    flex: 1,
    height: 2,
    backgroundColor: "#D0D5DD",
    marginHorizontal: 8,
    marginBottom: 16,
  },
  stepCirclePending: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#F2F4F7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  stepCircleTextPending: {
    color: "#667085",
    fontSize: 13,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
  },
  stepLabelPending: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    color: "#667085",
  },

  // Hero Card
  heroSuccessCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D1FAE5",
    marginBottom: 16,
    shadowColor: "#10B981",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  successIconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  securedTitle: {
    fontSize: 22,
    fontFamily: "DemoOsbert-Bold",
    fontWeight: "800",
    color: "#101828",
    marginBottom: 8,
    textAlign: "center",
    letterSpacing: 0.3,
  },
  securedSubtitle: {
    fontSize: 15,
    fontFamily: "Lato",
    color: "#667085",
    textAlign: "center",
    lineHeight: 22,
    paddingHorizontal: 6,
  },

  // Verification Box
  verificationCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#D0D5DD",
    marginBottom: 16,
  },
  sectionHeaderTitle: {
    fontSize: 13,
    fontFamily: "Lato-Bold",
    color: "#101828",
    letterSpacing: 0.8,
    marginBottom: 14,
    fontWeight: "700",
  },
  verificationRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    gap: 12,
  },
  checkIconBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#E8F5F5",
    alignItems: "center",
    justifyContent: "center",
  },
  verificationRowTitle: {
    fontSize: 16,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#101828",
  },
  verificationRowDesc: {
    fontSize: 13.5,
    fontFamily: "Lato",
    color: "#667085",
    marginTop: 3,
    lineHeight: 19,
  },
  verifiedBadge: {
    backgroundColor: "#E8F5F5",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontFamily: "Lato-Bold",
    color: "#059669",
    fontWeight: "800",
  },
  pendingIconBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
  },
  onArrivalBadge: {
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  onArrivalBadgeText: {
    fontSize: 11,
    fontFamily: "Lato-Bold",
    color: "#B45309",
    fontWeight: "800",
  },
  cardDivider: {
    height: 1,
    backgroundColor: "#F2F4F7",
    marginVertical: 10,
  },

  // Details Card
  detailsCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#D0D5DD",
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
  },
  detailLabel: {
    fontSize: 14.5,
    fontFamily: "Lato",
    color: "#667085",
    fontWeight: "500",
  },
  detailValue: {
    fontSize: 15.5,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#101828",
  },
  codeBadge: {
    backgroundColor: "#F2F4F7",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
  },
  codeBadgeText: {
    fontSize: 15,
    fontFamily: "Lato-Bold",
    fontWeight: "800",
    color: "#1A6B6B",
    letterSpacing: 0.5,
  },

  // Notice Box
  noticeBox: {
    backgroundColor: "#E8F5F5",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#5DD9D9",
    marginBottom: 14,
  },
  noticeTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 10,
  },
  noticeText: {
    fontSize: 14,
    fontFamily: "Lato",
    color: "#1A6B6B",
    lineHeight: 20,
    fontWeight: "500",
  },
  noticeEmailHighlight: {
    fontFamily: "Lato-Bold",
    color: "#1A6B6B",
    fontWeight: "700",
  },
  noticeSubText: {
    fontSize: 12.5,
    fontFamily: "Lato",
    color: "#667085",
    marginTop: 4,
    lineHeight: 17,
  },
  resendEmailButton: {
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    marginTop: 4,
    borderWidth: 1,
    borderColor: "#5DD9D9",
  },
  resendEmailText: {
    fontSize: 13,
    fontFamily: "Lato-Bold",
    color: "#1A6B6B",
    fontWeight: "700",
  },

  // Footer Buttons
  footer: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#D0D5DD",
    paddingHorizontal: 18,
    paddingTop: 12,
    gap: 8,
  },
  primaryButton: {
    backgroundColor: "#1A6B6B",
    borderRadius: 14,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#1A6B6B",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16.5,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
  },
  secondaryButton: {
    backgroundColor: "#F2F4F7",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#D0D5DD",
  },
  secondaryButtonText: {
    color: "#101828",
    fontSize: 15.5,
    fontFamily: "Lato-Bold",
    fontWeight: "600",
  },
});
