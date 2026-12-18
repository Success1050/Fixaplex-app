import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { initStripe, useStripe } from "@stripe/stripe-react-native";
import axios from "axios";
import { useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BASE_URL, LEGAL_URLS } from "../../config/api";
import { useAuthStore } from "../../store/useAuthStore";
import { useBookingStore } from "../../store/useBookingStore";
import { FIXAPLEX_SERVICE_CATALOG } from "../../utils/serviceCatalog";
import BrandHeader from "../../components/BrandHeader";

export default function BookingTerms() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userData = useAuthStore((state) => state.userData);
  const { initPaymentSheet, presentPaymentSheet } = useStripe();

  const {
    serviceId,
    addressLine1,
    addressLine2,
    addressLine3,
    town,
    county,
    postcode,
    categoryName,
    selectedServices,
    timingType,
    selectedDate,
    selectedTime,
    rawBookingDate,
    activeBookingId,
    setActiveBookingId,
    issueDescription,
    images,
    minPrice,
    maxPrice,
    charges: storeCharges,
    guestName,
    guestPhone,
    guestEmail,
    reset,
    addSubmittedJob,
  } = useBookingStore();

  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [termsTab, setTermsTab] = useState<'all' | 'booking' | 'privacy' | 'cancellation'>('all');

  const openLegalUrl = (url: string) => {
    Linking.openURL(url).catch(() =>
      Alert.alert("Unable to open link", `Please visit ${url} in your browser.`)
    );
  };

  const openTerms = (tab: 'all' | 'booking' | 'privacy' | 'cancellation' = 'all') => {
    setTermsTab(tab);
    setShowTermsModal(true);
  };
  const [loading, setLoading] = useState(false);

  const fullAddress = [addressLine1, addressLine2, addressLine3, town, county, postcode]
    .filter(Boolean)
    .join(", ");

  // Resolve service pricing from store or catalog
  const catalogItem = serviceId ? FIXAPLEX_SERVICE_CATALOG[String(serviceId)] : null;
  const rawMin = minPrice || catalogItem?.min_price || "140.00";
  const rawMax = maxPrice || catalogItem?.max_price || "220.00";
  const rawCharge = storeCharges || "25.00";

  const minNum = parseFloat(String(rawMin).replace(/[^0-9.]/g, "")) || 140;
  const maxNum = parseFloat(String(rawMax).replace(/[^0-9.]/g, "")) || 220;
  const chargesNum = parseFloat(String(rawCharge).replace(/[^0-9.]/g, "")) || 25;

  // Subtract the charges field from the max booking to get temporary card authorisation amount
  const holdAmount = Math.max(0, maxNum - chargesNum);

  // Formatted amounts
  const displayMin = minNum % 1 === 0 ? minNum.toFixed(0) : minNum.toFixed(2);
  const displayMax = maxNum % 1 === 0 ? maxNum.toFixed(0) : maxNum.toFixed(2);
  const displayCharges = chargesNum % 1 === 0 ? chargesNum.toFixed(0) : chargesNum.toFixed(2);
  const displayHold = holdAmount % 1 === 0 ? holdAmount.toFixed(0) : holdAmount.toFixed(2);

  const formattedMax = maxNum.toFixed(2);
  const formattedCharges = chargesNum.toFixed(2);
  const formattedHold = holdAmount.toFixed(2);

  const resolvedCategoryName = categoryName || catalogItem?.name || "Plumbing";

  const getTimingFormatted = () => {
    if (timingType === "Future") {
      return `${selectedDate}${selectedTime ? ` • ${selectedTime}` : ''}`;
    }
    if (timingType === "Tomorrow") {
      return `Tomorrow${selectedTime ? ` • ${selectedTime}` : ''}`;
    }
    if (timingType === "ASAP") {
      return "ASAP (Technician arriving soon)";
    }
    return timingType || "Scheduled Service";
  };

  const getCallOutCharge = () => {
    const sName = (categoryName || catalogItem?.name || "").toLowerCase();
    if (sName.includes("plumb") || sName.includes("pipe") || sName.includes("leak") || sName.includes("tap")) {
      return "120.00";
    }
    if (sName.includes("electr") || sName.includes("wire") || sName.includes("light") || sName.includes("socket")) {
      return "120.00";
    }
    if (sName.includes("clean") || sName.includes("carpet") || sName.includes("sofa")) {
      return "60.00";
    }
    if (sName.includes("handy") || sName.includes("furniture") || sName.includes("assembl")) {
      return "80.00";
    }
    return minNum ? minNum.toFixed(2) : "120.00";
  };
  const callOutCharge = getCallOutCharge();

  const renderServiceIcon = () => {
    const sName = (categoryName || catalogItem?.name || "").toLowerCase();
    if (sName.includes("radiator") || sName.includes("heat")) {
      return <MaterialCommunityIcons name="radiator" size={24} color="#0F766E" />;
    }
    if (
      sName.includes("plumb") ||
      sName.includes("leak") ||
      sName.includes("tap") ||
      sName.includes("pipe") ||
      sName.includes("toilet") ||
      sName.includes("drain") ||
      sName.includes("shower")
    ) {
      return <MaterialCommunityIcons name="water-pump" size={24} color="#0F766E" />;
    }
    if (
      sName.includes("electr") ||
      sName.includes("wire") ||
      sName.includes("fuse") ||
      sName.includes("socket") ||
      sName.includes("light")
    ) {
      return <Ionicons name="flash-outline" size={24} color="#0F766E" />;
    }
    if (sName.includes("clean") || sName.includes("carpet") || sName.includes("sofa")) {
      return <Ionicons name="sparkles-outline" size={24} color="#0F766E" />;
    }
    if (sName.includes("handy") || sName.includes("repair") || sName.includes("assembl")) {
      return <Ionicons name="construct-outline" size={24} color="#0F766E" />;
    }
    return <MaterialCommunityIcons name="radiator" size={24} color="#0F766E" />;
  };

  const handleBookingSuccess = async (response: any) => {
    const bookingData = response.data?.bookingData;
    const bookingId = bookingData?.booking_id || bookingData?.id;
    const bookingCode = bookingData?.booking_code;
    const depositAmount =
      bookingData?.deposit_amount || response.data?.payment?.amount || formattedCharges;
    const rawMsg =
      response.data?.msg ||
      "Your booking request has been confirmed. A certified technician is being matched to your job.";
    const cleanMsg = rawMsg.replace(/\/n/g, "\n");

    const cleanCode = (c: string) => String(c || "").trim().toUpperCase().replace(/\s+/g, "");
    if (bookingId) {
      await SecureStore.setItemAsync(`deposit_paid_${bookingId}`, "true").catch(() => { });
    }
    if (bookingCode) {
      await SecureStore.setItemAsync(`deposit_paid_${cleanCode(bookingCode)}`, "true").catch(() => { });
    }

    addSubmittedJob({
      id: bookingId || Math.random().toString(),
      bookingCode: bookingCode,
      serviceId,
      address: bookingData?.address || fullAddress,
      categoryName: categoryName || "Service Request",
      status: "Pending",
      depositAmount: depositAmount,
      depositPaid: true,
      createdAt: new Date().toISOString(),
    });

    // Step 1 Deposit successfully paid - proceed to Booking Confirmation (Pre-auth happens on-site when technician arrives)
    const customerEmail = userData?.email || guestEmail || "";
    router.replace({
      pathname: "/booking/confirmation" as any,
      params: {
        booking_id: String(bookingId || activeBookingId || ""),
        booking_code: String(bookingCode || ""),
        service_name: String(categoryName || "Service Request"),
        step_1_payment: String(depositAmount),
        step_2_authorisation: String(formattedHold),
        booking_date: String(bookingData?.booking_date || getTimingFormatted() || ""),
        customer_email: String(customerEmail),
        mode: "deposit_only",
      },
    });
  };

  const handleSecureBooking = async () => {
    if (!agreedToTerms) {
      Alert.alert("Agreement Required", "Please accept the Fixaplex Booking Terms to proceed.");
      return;
    }

    setLoading(true);
    try {
      const token = await SecureStore.getItemAsync("userToken");
      if (!token) {
        setLoading(false);
        Alert.alert(
          "Login Required",
          "Please log in or register an account to secure your booking and payment.",
          [
            {
              text: "Log In",
              onPress: () => router.push("/login" as any),
            },
            {
              text: "Register",
              onPress: () => router.push("/register" as any),
            },
            {
              text: "Cancel",
              style: "cancel",
            },
          ]
        );
        return;
      }

      const formData = new FormData();

      // Send booking_id if retrying an unpaid booking
      if (activeBookingId) {
        formData.append("booking_id", String(activeBookingId));
      }

      formData.append("service_id", String(serviceId || "1"));
      formData.append("area_id", "0");

      // Contact Details
      const contactName = userData?.full_name || userData?.name || guestName || "";
      const contactPhone = userData?.phone || userData?.phone_number || guestPhone || "";
      const contactEmail = userData?.email || guestEmail || "";
      if (contactName) formData.append("full_name", contactName);
      if (contactPhone) formData.append("phone_number", contactPhone);
      if (contactEmail) {
        formData.append("email", contactEmail);
        formData.append("user_email", contactEmail);
        formData.append("customer_email", contactEmail);
      }

      // Notes
      formData.append("notes", issueDescription || "");

      // Address Fields
      const resolvedTown = town?.trim() || county?.trim() || "Dublin";
      formData.append("address_line1", addressLine1 || "");
      if (addressLine2) formData.append("address_line2", addressLine2);
      if (addressLine3) formData.append("address_line3", addressLine3);
      formData.append("town", resolvedTown);
      if (county) formData.append("county", county);
      if (postcode) formData.append("postcode", postcode);
      formData.append("address", fullAddress || "");

      // Schedule (asap | tomorrow | future)
      const schedType = (timingType || "ASAP").toLowerCase();
      formData.append("schedule_type", schedType);

      if (schedType === "tomorrow") {
        const tomorrowTime = selectedTime?.trim() || "10:00 AM";
        formData.append("booking_time", tomorrowTime);
      } else if (schedType === "future") {
        let formattedDate = rawBookingDate;
        if (!formattedDate && selectedDate) {
          const parsed = new Date(selectedDate);
          if (!isNaN(parsed.getTime())) {
            formattedDate = parsed.toISOString().split("T")[0];
          } else {
            formattedDate = selectedDate;
          }
        }
        if (formattedDate) {
          formData.append("booking_date", formattedDate);
        }
        if (selectedTime?.trim()) {
          formData.append("booking_time", selectedTime.trim());
        }
      }

      // Stripe mobile SDK API version for ephemeral key creation
      formData.append("stripe_version", "2020-08-27");

      // Terms Agreement
      formData.append("terms_accepted", "1");
      formData.append("terms_version", "2026-09");

      // Attach images (up to 6 photos, max 5MB each)
      if (images && images.length > 0) {
        images.slice(0, 6).forEach((imgAsset, idx) => {
          formData.append("images[]", {
            uri: String(imgAsset.uri),
            name: String(imgAsset.fileName || `issue_photo_${idx + 1}.jpg`),
            type: String(imgAsset.mimeType || "image/jpeg"),
          } as any);
        });
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
      };

      console.log("[book_service] Submitting booking request...");
      const response = await axios.post(`${BASE_URL}/clients/jobs/book_service.php`, formData, {
        headers,
      });

      console.log("[book_service] Response:", JSON.stringify(response.data, null, 2));

      // Always capture activeBookingId if returned so retries update instead of duplicating
      const savedBookingId =
        response.data?.bookingData?.booking_id || response.data?.bookingData?.id;
      if (savedBookingId) {
        setActiveBookingId(savedBookingId);
      }

      // Handle backend failure response (e.g. paymentError with retryable: true)
      if (response.data && response.data.success === false) {
        setLoading(false);
        if (response.data.retryable) {
          Alert.alert(
            "Payment Setup Incomplete",
            response.data.msg ||
            "Your booking was saved, but payment preparation failed. Tap retry to start payment.",
            [
              { text: "Retry Payment", onPress: handleSecureBooking },
              { text: "Later", style: "cancel" },
            ]
          );
        } else {
          Alert.alert(
            "Booking Notice",
            response.data.msg || "Unable to complete booking. Please try again."
          );
        }
        return;
      }

      const payment = response.data?.payment;

      // Handle Stripe Payment Sheet
      if (payment && payment.required) {
        const clientSecret =
          payment.payment_intent_client_secret ||
          payment.client_secret ||
          payment.paymentIntentClientSecret;

        if (clientSecret) {
          const publishableKey = payment.publishable_key || payment.publishableKey;
          if (publishableKey) {
            console.log("[Stripe] Initializing Stripe with backend publishableKey...");
            await initStripe({
              publishableKey,
              merchantIdentifier: "merchant.com.john_1050.ibb",
              urlScheme: "ibb",
            });
          }

          console.log("[Stripe] Initializing Payment Sheet with client secret...");
          const customerId = payment.customer_id ? String(payment.customer_id) : undefined;
          const ephemeralKey =
            payment.ephemeral_key && String(payment.ephemeral_key).length > 0
              ? String(payment.ephemeral_key)
              : undefined;

          const { error: initError } = await initPaymentSheet({
            paymentIntentClientSecret: clientSecret,
            merchantDisplayName: "Fixaplex",
            customerId: customerId,
            customerEphemeralKeySecret: ephemeralKey,
            allowsDelayedPaymentMethods: true,
            returnURL: "ibb://stripe-redirect",
          });

          if (initError) {
            console.error("[Stripe] initPaymentSheet error:", initError);
            Alert.alert("Payment Error", initError.message || "Failed to initialize payment sheet.");
            setLoading(false);
            return;
          }

          setLoading(false);
          console.log("[Stripe] Presenting Payment Sheet...");
          const { error: presentError } = await presentPaymentSheet();

          if (presentError) {
            console.warn("[Stripe] presentPaymentSheet result:", presentError);
            if (presentError.code === "Canceled") {
              Alert.alert(
                "Payment Incomplete",
                "Your booking is saved in pending status. You can resume payment at any time to confirm it."
              );
            } else {
              Alert.alert("Payment Failed", presentError.message || "Could not complete payment.");
            }
            return;
          }

          // Payment successful! Webhook marks payment_status = deposit_paid
          console.log("[Stripe] Payment completed successfully!");
          await handleBookingSuccess(response);
          return;
        } else {
          console.warn("[Stripe] payment.required is true but no client_secret found in payment block");
        }
      }

      // Fallback for bookings where payment.required is false
      if (response.data && (response.data.success || response.data.bookingData)) {
        await handleBookingSuccess(response);
      } else {
        Alert.alert(
          "Booking Notice",
          response.data?.msg || "Unable to complete booking. Please try again."
        );
      }
    } catch (error: any) {
      console.error("Booking submission error:", error);
      const serverMsg =
        error?.response?.data?.msg ||
        error?.message ||
        "There was an issue processing your booking.";
      Alert.alert("Booking Error", serverMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Brand Banner */}
      <BrandHeader />

      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={22} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Review & Secure Booking</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Card 1: Temporary Card Authorisation */}
        <View style={styles.authHoldCard}>
          <View style={styles.cardTopRow}>
            <View style={styles.cardIconCircle}>
              <Ionicons name="shield-checkmark-outline" size={20} color="#1A6B6B" />
            </View>
            <Text style={styles.cardMainTitleAuth}>TEMPORARY CARD AUTHORIZATION</Text>
            <Text style={styles.authHoldAmount}>Up to €{formattedHold}</Text>
          </View>
          <Text style={styles.cardSubText}>
            A temporary hold for the remaining amount up to €{displayHold} will be requested when your professional arrives on-site. This is not an additional charge. Your final price requires your approval.
          </Text>
        </View>

        {/* Card 5: Applicable Call-Out Charge */}
        <View style={styles.callOutCard}>
          <View style={styles.callOutHeaderRow}>
            <View style={styles.callOutIconCircle}>
              <Ionicons name="call" size={18} color="#1D4ED8" />
            </View>
            <View style={styles.callOutHeaderTexts}>
              <Text style={styles.callOutHeaderTitle}>APPLICABLE CALL-OUT CHARGE</Text>
              <Text style={styles.callOutAmountText}>{resolvedCategoryName}: €{callOutCharge}</Text>
              <Text style={styles.callOutSubText}>(includes your €{formattedCharges} booking payment)</Text>
            </View>
          </View>
        </View>

        {/* Card 6: How Your Booking Works */}
        <View style={styles.howItWorksCard}>
          <View style={styles.howItWorksHeaderRow}>
            <Ionicons name="information-circle" size={18} color="#1A6B6B" style={{ marginRight: 6 }} />
            <Text style={styles.howItWorksHeaderTitle}>HOW YOUR BOOKING WORKS</Text>
          </View>
          <View style={styles.howItWorksList}>
            <View style={styles.howItWorksItem}>
              <Ionicons name="checkmark-circle" size={16} color="#1A6B6B" style={styles.howItWorksIcon} />
              <Text style={styles.howItWorksText}>
                Your booking is confirmed once you pay the secure booking deposit. Pre-authorisation hold will be requested when the professional arrives on-site.
              </Text>
            </View>
            <View style={styles.howItWorksItem}>
              <Ionicons name="checkmark-circle" size={16} color="#1A6B6B" style={styles.howItWorksIcon} />
              <Text style={styles.howItWorksText}>
                You'll receive updates: On My Way, Arrived and Job in Progress.
              </Text>
            </View>
            <View style={styles.howItWorksItem}>
              <Ionicons name="checkmark-circle" size={16} color="#1A6B6B" style={styles.howItWorksIcon} />
              <Text style={styles.howItWorksText}>
                The professional will provide a final quotation for your approval before work proceeds.
              </Text>
            </View>
            <View style={styles.howItWorksItem}>
              <Ionicons name="checkmark-circle" size={16} color="#1A6B6B" style={styles.howItWorksIcon} />
              <Text style={styles.howItWorksText}>
                Additional work or material cost must be approved by you.
              </Text>
            </View>
          </View>
        </View>

        {/* Card 7: Cancellation & Refund Terms */}
        <View style={styles.refundTermsCard}>
          <View style={styles.refundHeaderRow}>
            <Ionicons name="warning" size={16} color="#D97706" style={{ marginRight: 6 }} />
            <Text style={styles.refundHeaderTitle}>CANCELLATION & REFUND TERMS</Text>
          </View>
          <View style={styles.refundTable}>
            <View style={styles.refundTableRow}>
              <Text style={styles.refundTableBullet}>•</Text>
              <Text style={styles.refundTableCondition}>Before technician is dispatched / If technician cancels:</Text>
              <Text style={styles.refundTableResult}>100% Refund (€{formattedCharges})</Text>
            </View>
            <View style={styles.refundTableRow}>
              <Text style={styles.refundTableBullet}>•</Text>
              <Text style={styles.refundTableCondition}>If no professional found:</Text>
              <Text style={styles.refundTableResult}>100% Refund</Text>
            </View>
            <View style={styles.refundTableRow}>
              <Text style={styles.refundTableBullet}>•</Text>
              <Text style={styles.refundTableCondition}>After technician is dispatched:</Text>
              <Text style={styles.refundTableResult}>No refund (0%)</Text>
            </View>
            <View style={styles.refundTableRow}>
              <Text style={styles.refundTableBullet}>•</Text>
              <Text style={styles.refundTableCondition}>If you decline on site quote:</Text>
              <Text style={styles.refundTableResult}>€{formattedCharges} applied to call-out</Text>
            </View>
          </View>
        </View>

        {/* Terms Agreement Checkbox & Link */}
        <View style={styles.agreementSection}>
          <TouchableOpacity
            style={styles.checkboxTouch}
            activeOpacity={0.8}
            onPress={() => setAgreedToTerms(!agreedToTerms)}
          >
            <View style={[styles.checkboxSquare, agreedToTerms && styles.checkboxSquareActive]}>
              {agreedToTerms && <Ionicons name="checkmark" size={15} color="#FFFFFF" />}
            </View>
            <View style={styles.agreementTextContainer}>
              <Text style={styles.agreementText}>
                I agree to the Fixaplex{" "}
                <Text style={styles.agreementLink} onPress={() => openLegalUrl(LEGAL_URLS.terms)}>
                  Terms of Service
                </Text>
                ,{" "}
                <Text style={styles.agreementLink} onPress={() => openTerms('booking')}>
                  Booking Terms
                </Text>
                ,{" "}
                <Text style={styles.agreementLink} onPress={() => openTerms('cancellation')}>
                  Cancellation Policy
                </Text>
                ,{" "}
                <Text style={styles.agreementLink} onPress={() => openLegalUrl(LEGAL_URLS.privacy)}>
                  Privacy Policy
                </Text>
                , and{" "}
                <Text style={styles.agreementLink} onPress={() => openLegalUrl(LEGAL_URLS.cookies)}>
                  Cookie Policy
                </Text>
                .
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Bottom Floating/Fixed Footer Button */}
      <View
        style={[
          styles.footer,
          { paddingBottom: Math.max(insets.bottom + 12, Platform.OS === "android" ? 28 : 20) },
        ]}
      >
        <TouchableOpacity
          style={[styles.secureButton, (!agreedToTerms || loading) && styles.secureButtonDisabled]}
          onPress={handleSecureBooking}
          disabled={!agreedToTerms || loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.secureButtonText}>
              Confirm Booking & Pay €{formattedCharges}
            </Text>
          )}
        </TouchableOpacity>
        <View style={styles.stripeTrustRow}>
          <Ionicons name="lock-closed" size={13} color="#64748B" style={{ marginRight: 5 }} />
          <Text style={styles.stripeTrustText}>Secure payment powered by Stripe</Text>
        </View>
      </View>

      {/* Full Terms & Conditions Modal */}
      <Modal visible={showTermsModal} animationType="slide" transparent statusBarTranslucent>
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalSheet,
              {
                paddingBottom: Math.max(
                  insets.bottom + 24,
                  Platform.OS === "android" ? 64 : 32
                ),
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Fixaplex Terms & Policies</Text>
              <TouchableOpacity onPress={() => setShowTermsModal(false)}>
                <Ionicons name="close-circle" size={26} color="#6b7280" />
              </TouchableOpacity>
            </View>

            {/* Quick Filter Tabs */}
            <View style={styles.modalTabsRow}>
              <TouchableOpacity
                style={[styles.modalTabChip, termsTab === 'all' && styles.modalTabChipActive]}
                onPress={() => setTermsTab('all')}
              >
                <Text style={[styles.modalTabChipText, termsTab === 'all' && styles.modalTabChipTextActive]}>All</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalTabChip, termsTab === 'booking' && styles.modalTabChipActive]}
                onPress={() => setTermsTab('booking')}
              >
                <Text style={[styles.modalTabChipText, termsTab === 'booking' && styles.modalTabChipTextActive]}>Booking</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalTabChip, termsTab === 'cancellation' && styles.modalTabChipActive]}
                onPress={() => setTermsTab('cancellation')}
              >
                <Text style={[styles.modalTabChipText, termsTab === 'cancellation' && styles.modalTabChipTextActive]}>Cancellation</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalTabChip, termsTab === 'privacy' && styles.modalTabChipActive]}
                onPress={() => setTermsTab('privacy')}
              >
                <Text style={[styles.modalTabChipText, termsTab === 'privacy' && styles.modalTabChipTextActive]}>Privacy & GDPR</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {(termsTab === 'all' || termsTab === 'booking') && (
                <>
                  <Text style={styles.termsHeading}>1. Booking Deposit</Text>
                  <Text style={styles.termsParagraph}>
                    A €{formattedCharges} booking payment is charged upon securing your booking. This payment secures the allocated time slot and covers initial technician dispatch. The entire €{formattedCharges} amount is credited in full towards your final approved job price.
                  </Text>

                  <Text style={styles.termsHeading}>2. Temporary Card Authorisation</Text>
                  <Text style={styles.termsParagraph}>
                    A temporary hold for up to €{formattedHold} covers the remaining amount. This is not an immediate charge. Your final price requires your approval before any work begins.
                  </Text>

                  <Text style={styles.termsHeading}>3. On-Site Quote & Inspection</Text>
                  <Text style={styles.termsParagraph}>
                    All online estimates are indicative only. When your technician arrives, they inspect the issue and confirm a clear, final quote. You have full discretion to approve or decline the final quote.
                  </Text>

                  <Text style={styles.termsHeading}>5. Safety & Standards</Text>
                  <Text style={styles.termsParagraph}>
                    All Fixaplex technicians are verified professionals. We maintain rigorous standards and provide dispute resolution for complete peace of mind.
                  </Text>
                </>
              )}

              {(termsTab === 'all' || termsTab === 'cancellation') && (
                <>
                  <Text style={styles.termsHeading}>4. Cancellation & Refunds</Text>
                  <Text style={styles.termsParagraph}>
                    Cancel within the free cancellation window for a refund, subject to the Fixaplex Booking Terms. If the technician is already dispatched or on-site, call-out compensation applies.
                  </Text>
                </>
              )}

              {(termsTab === 'all' || termsTab === 'privacy') && (
                <>
                  <Text style={styles.termsHeading}>6. Privacy Statement & GDPR Compliance</Text>
                  <Text style={styles.termsParagraph}>
                    Fixaplex processes your personal data (name, contact details, address, service requests) in full compliance with the General Data Protection Regulation (GDPR) and Irish Data Protection legislation. Your data is used exclusively to facilitate technician dispatch, process payments, and support customer dispute resolution. You have the right to request access, rectification, or deletion of your personal data at any time.
                  </Text>

                  <Text style={styles.termsHeading}>7. Cookie & Local Storage Notice</Text>
                  <Text style={styles.termsParagraph}>
                    We use secure local device storage and essential session tokens exclusively for platform functionality, maintaining active authentication, preserving booking state, and ensuring secure payment processing. We do not store third-party advertising tracking cookies without your consent.
                  </Text>

                  <Text style={styles.termsHeading}>8. Platform Terms & Jurisdiction</Text>
                  <Text style={styles.termsParagraph}>
                    Fixaplex is a technology platform connecting independent qualified service technicians with clients. All platform services and terms are governed by the laws of Ireland.
                  </Text>
                </>
              )}

              <Text style={styles.termsHeading}>Full Policies</Text>
              <Text style={styles.termsParagraph}>
                Read the complete{" "}
                <Text style={styles.agreementLink} onPress={() => openLegalUrl(LEGAL_URLS.terms)}>
                  Terms & Conditions
                </Text>
                ,{" "}
                <Text style={styles.agreementLink} onPress={() => openLegalUrl(LEGAL_URLS.privacy)}>
                  Privacy Policy
                </Text>
                {" "}and{" "}
                <Text style={styles.agreementLink} onPress={() => openLegalUrl(LEGAL_URLS.cookies)}>
                  Cookie Policy
                </Text>
                {" "}on fixaplex.ie.
              </Text>
            </ScrollView>

            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => {
                setAgreedToTerms(true);
                setShowTermsModal(false);
              }}
            >
              <Text style={styles.modalCloseButtonText}>I Understand & Agree</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    paddingTop: Platform.OS === "android" ? 40 : 0,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: "DemoOsbert-Bold",
    fontWeight: "700",
    color: "#0F172A",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 14,
  },

  // Card 1: Selected Service & Appointment Info
  serviceInfoCard: {
    backgroundColor: "#ECFDF5",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    flexDirection: "row",
    alignItems: "center",
  },
  serviceInfoIconWrapper: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#D1FAE5",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  serviceInfoContent: {
    flex: 1,
    gap: 3,
  },
  serviceInfoTitle: {
    fontSize: 16,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#065F46",
    marginBottom: 2,
  },
  serviceInfoRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  serviceInfoSubText: {
    fontSize: 13,
    fontFamily: "Lato",
    color: "#047857",
    flex: 1,
  },

  // Card 2: Estimated Service Cost
  costCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  costCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  costIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#E6F7F5",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  costHeaderTexts: {
    flex: 1,
  },
  costSectionLabel: {
    fontSize: 11,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#0F766E",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  costPriceRange: {
    fontSize: 22,
    fontFamily: "DemoOsbert-Bold",
    fontWeight: "800",
    color: "#0F172A",
  },
  costExplainer: {
    fontSize: 12,
    fontFamily: "Lato",
    color: "#64748B",
    lineHeight: 17,
  },

  // Card 3: Payment Summary
  paymentSummaryCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  paymentSummaryHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  paymentSummaryTitle: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#0F172A",
    letterSpacing: 0.5,
  },
  paymentSummaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 2,
  },
  paymentSummaryLabel: {
    fontSize: 13.5,
    fontFamily: "Lato-Bold",
    color: "#334155",
    flex: 1,
  },
  paymentSummaryValue: {
    fontSize: 14.5,
    fontFamily: "Lato-Bold",
    color: "#0F172A",
    marginLeft: 10,
  },

  // Card 1: Temporary Card Authorisation
  authHoldCard: {
    backgroundColor: "#E8F5F5",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1.5,
    borderColor: "#5DD9D9",
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  cardIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  cardMainTitleAuth: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#1A6B6B",
    flex: 1,
    letterSpacing: 0.5,
    paddingRight: 6,
  },
  authHoldAmount: {
    fontSize: 15.5,
    fontFamily: "DemoOsbert-Bold",
    fontWeight: "800",
    color: "#1A6B6B",
  },
  cardSubText: {
    fontSize: 12,
    fontFamily: "Lato",
    color: "#667085",
    lineHeight: 17,
  },

  // Card 2: Applicable Call-Out Charge
  callOutCard: {
    backgroundColor: "#F2F4F7",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#D0D5DD",
  },
  callOutHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  callOutIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#E8F5F5",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    marginTop: 2,
  },
  callOutHeaderTexts: {
    flex: 1,
  },
  callOutHeaderTitle: {
    fontSize: 11,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#667085",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  callOutAmountText: {
    fontSize: 15.5,
    fontFamily: "DemoOsbert-Bold",
    fontWeight: "800",
    color: "#101828",
    marginBottom: 2,
  },
  callOutSubText: {
    fontSize: 12,
    fontFamily: "Lato",
    color: "#667085",
  },

  // Card 3: How Your Booking Works
  howItWorksCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#D0D5DD",
  },
  howItWorksHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  howItWorksHeaderTitle: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#101828",
    letterSpacing: 0.5,
  },
  howItWorksList: {
    gap: 10,
  },
  howItWorksItem: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  howItWorksIcon: {
    marginRight: 8,
    marginTop: 2,
  },
  howItWorksText: {
    fontSize: 12.5,
    fontFamily: "Lato",
    color: "#101828",
    lineHeight: 18,
    flex: 1,
  },

  // Card 4: Cancellation & Refund Terms
  refundTermsCard: {
    backgroundColor: "#FFFBEB",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  refundHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  refundHeaderTitle: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#D97706",
    letterSpacing: 0.5,
  },
  refundTable: {
    gap: 8,
  },
  refundTableRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  refundTableBullet: {
    fontSize: 13,
    color: "#D97706",
    marginRight: 4,
  },
  refundTableCondition: {
    fontSize: 12,
    fontFamily: "Lato",
    color: "#667085",
    lineHeight: 16,
    flex: 1,
  },
  refundTableResult: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    color: "#D97706",
    marginLeft: 6,
    textAlign: "right",
  },

  tableDivider: {
    height: 1,
    backgroundColor: "#F1F5F9",
    marginVertical: 10,
  },

  // Checkbox Section
  agreementSection: {
    marginTop: 4,
    paddingHorizontal: 2,
  },
  checkboxTouch: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  checkboxSquare: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: "#D0D5DD",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
    backgroundColor: "transparent",
  },
  checkboxSquareActive: {
    backgroundColor: "#1A6B6B",
    borderColor: "#1A6B6B",
  },
  agreementTextContainer: {
    flex: 1,
  },
  agreementText: {
    fontSize: 12.5,
    fontFamily: "Lato",
    color: "#667085",
    lineHeight: 18,
  },
  agreementLink: {
    color: "#1A6B6B",
    textDecorationLine: "underline",
    fontFamily: "Lato-Bold",
  },
  viewTermsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  viewTermsLinkText: {
    fontSize: 12.5,
    fontFamily: "Lato-Bold",
    fontWeight: "600",
    color: "#1A6B6B",
    marginRight: 2,
  },

  // Footer Button
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#F2F4F7",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
  },
  secureButton: {
    backgroundColor: "#1A6B6B",
    height: 52,
    borderRadius: 26,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  secureButtonDisabled: {
    backgroundColor: "#D0D5DD",
  },
  secureButtonText: {
    fontSize: 16,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#FFFFFF",
  },
  stripeTrustRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  stripeTrustText: {
    fontSize: 11.5,
    fontFamily: "Lato",
    color: "#98A2B3",
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: "85%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: "DemoOsbert-Bold",
    color: "#101828",
    fontWeight: "bold",
  },
  modalScroll: {
    marginBottom: 16,
  },
  termsHeading: {
    fontSize: 14,
    fontFamily: "Lato-Bold",
    color: "#101828",
    marginTop: 12,
    marginBottom: 4,
  },
  termsParagraph: {
    fontSize: 13,
    fontFamily: "Lato",
    color: "#667085",
    lineHeight: 18,
  },
  modalCloseButton: {
    backgroundColor: "#1A6B6B",
    paddingVertical: 14,
    borderRadius: 24,
    alignItems: "center",
    marginBottom: Platform.OS === "android" ? 10 : 0,
  },
  modalCloseButtonText: {
    color: "#FFFFFF",
    fontFamily: "Lato-Bold",
    fontSize: 15,
  },
  modalTabsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
    flexWrap: "wrap",
  },
  modalTabChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: "#F2F4F7",
  },
  modalTabChipActive: {
    backgroundColor: "#E8F5F5",
  },
  modalTabChipText: {
    fontSize: 12,
    fontFamily: "Lato",
    color: "#667085",
  },
  modalTabChipTextActive: {
    fontFamily: "Lato-Bold",
    color: "#1A6B6B",
  },
});
