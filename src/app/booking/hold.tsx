import React, { useCallback, useEffect, useState } from "react";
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
import { Ionicons, FontAwesome5 } from "@expo/vector-icons";
import axios from "axios";
import * as SecureStore from "expo-secure-store";
import { initStripe, useStripe } from "@stripe/stripe-react-native";
import { BASE_URL } from "../../config/api";
import { useBookingStore } from "../../store/useBookingStore";
import { useAuthStore } from "../../store/useAuthStore";
import BrandHeader from "../../components/BrandHeader";
import { FIXAPLEX_SERVICE_CATALOG } from "../../utils/serviceCatalog";
import { isBookingHoldAuthorized } from "../../utils/paymentStatus";

interface StoredCard {
  payment_method_id?: string;
  brand?: string;
  last4?: string;
  exp_month?: number;
  exp_year?: number;
  masked?: string;
}

export default function BookingHold() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();

  const fromOnSite = params.fromOnSite !== "false";

  const storeServiceId = useBookingStore((state) => state.serviceId);
  const storeCategoryName = useBookingStore((state) => state.categoryName);
  const storeMinPrice = useBookingStore((state) => state.minPrice);
  const storeMaxPrice = useBookingStore((state) => state.maxPrice);
  const storeCharges = useBookingStore((state) => state.charges);
  const storeActiveBookingId = useBookingStore((state) => state.activeBookingId);
  const guestEmail = useBookingStore((state) => state.guestEmail);
  const addSubmittedJob = useBookingStore((state) => state.addSubmittedJob);
  const userData = useAuthStore((state) => state.userData);
  const customerEmail = userData?.email || guestEmail || "";

  // Resolved booking ID from params or store
  const resolvedBookingId =
    (params.booking_id as string) ||
    (params.id as string) ||
    (storeActiveBookingId ? String(storeActiveBookingId) : "");

  const initialBookingCode = (params.booking_code as string) || "";
  const initialServiceName =
    (params.service_name as string) || storeCategoryName || "Service Request";

  // Financial calculations (do not rely solely on store fallbacks when opened on-site)
  const rawMax =
    (params.max_price as string) || storeMaxPrice || "";
  const rawCharges =
    (params.deposit_amount as string) || storeCharges || "";
  const rawHold = params.hold_amount as string;

  const parsedParamMax = rawMax ? parseFloat(String(rawMax).replace(/[^0-9.]/g, "")) : NaN;
  const parsedParamDeposit = rawCharges ? parseFloat(String(rawCharges).replace(/[^0-9.]/g, "")) : NaN;
  const parsedParamHold = rawHold ? parseFloat(String(rawHold).replace(/[^0-9.]/g, "")) : NaN;

  const depositNum = !isNaN(parsedParamDeposit) ? parsedParamDeposit : 0;
  const maxNum = !isNaN(parsedParamMax) ? parsedParamMax : 0;
  const calculatedHold = maxNum > 0 ? Math.max(0, maxNum - depositNum) : 0;

  const initialHoldAmount = !isNaN(parsedParamHold) ? parsedParamHold : calculatedHold;

  // Local state
  const [holdAmount, setHoldAmount] = useState<number>(initialHoldAmount);
  const [depositAmount, setDepositAmount] = useState<number>(depositNum);
  const [maxPrice, setMaxPrice] = useState<number>(maxNum);
  const [bookingCode, setBookingCode] = useState<string>(initialBookingCode);
  const [serviceName, setServiceName] = useState<string>(initialServiceName);
  const [storedCard, setStoredCard] = useState<StoredCard | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(true);
  const [authorizing, setAuthorizing] = useState<boolean>(false);

  // Format numbers cleanly
  const formattedHold =
    holdAmount % 1 === 0 ? holdAmount.toFixed(0) : holdAmount.toFixed(2);
  const formattedDeposit =
    depositAmount % 1 === 0 ? depositAmount.toFixed(0) : depositAmount.toFixed(2);
  const formattedMax =
    maxPrice % 1 === 0 ? maxPrice.toFixed(0) : maxPrice.toFixed(2);

  // Handle hardware / back press
  const handleExitPrompt = useCallback(() => {
    const exitToScreen = () => {
      if (router.canGoBack()) {
        router.back();
      } else if (resolvedBookingId) {
        router.replace({
          pathname: "/user-job/[id]" as any,
          params: { id: String(resolvedBookingId) },
        });
      } else {
        router.replace("/(tabs)/jobs" as any);
      }
    };

    Alert.alert(
      "Hold Authorisation Required",
      fromOnSite
        ? `Your technician has arrived on-site. A temporary card pre-authorisation hold of €${formattedHold} is required before work can begin.`
        : `Your booking deposit of €${formattedDeposit} was received, but the temporary card hold has not been authorised yet.\n\nA card hold is required before work can proceed.`,
      [
        {
          text: "Exit Anyway",
          style: "destructive",
          onPress: exitToScreen,
        },
        {
          text: "Stay & Authorise",
          style: "cancel",
        },
      ]
    );
    return true;
  }, [formattedDeposit, formattedHold, fromOnSite, resolvedBookingId, router]);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      handleExitPrompt
    );
    return () => backHandler.remove();
  }, [handleExitPrompt]);

  // Load preview data from authorize_hold.php with get_booking_details fallback
  const fetchHoldPreview = useCallback(async () => {
    if (!resolvedBookingId) {
      setPreviewLoading(false);
      return;
    }

    try {
      setPreviewLoading(true);
      const token = await SecureStore.getItemAsync("userToken");
      if (!token) {
        setPreviewLoading(false);
        return;
      }

      const formData = new FormData();
      formData.append("booking_id", String(resolvedBookingId));
      formData.append("action", "preview");

      let previewResData: any = null;
      try {
        const res = await axios.post(
          `${BASE_URL}/clients/jobs/authorize_hold.php`,
          formData,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "multipart/form-data",
            },
          }
        );
        previewResData = res.data;
        console.log("[authorize_hold] preview response:", previewResData);
      } catch (previewErr: any) {
        console.warn("[authorize_hold] preview request failed:", previewErr?.message || previewErr);
      }

      if (previewResData && previewResData.success) {
        // Check if hold is already authorised on server so user isn't double-prompted
        if (isBookingHoldAuthorized(previewResData.bookingData, previewResData)) {
          await SecureStore.setItemAsync(`hold_authorized_${resolvedBookingId}`, "true").catch(() => {});
          router.replace({
            pathname: "/user-job/[id]" as any,
            params: { id: String(resolvedBookingId), holdAuthorized: "true" },
          });
          return;
        }

        if (previewResData.stored_card) {
          setStoredCard(previewResData.stored_card);
        }

        let resolvedHold: number | null = null;
        if (previewResData.hold_amount !== undefined) {
          const num = parseFloat(String(previewResData.hold_amount));
          if (!isNaN(num)) {
            resolvedHold = num;
            setHoldAmount(num);
          }
        } else if (previewResData.verification?.step_2_authorisation !== undefined) {
          const num = parseFloat(String(previewResData.verification.step_2_authorisation));
          if (!isNaN(num)) {
            resolvedHold = num;
            setHoldAmount(num);
          }
        }

        let resolvedDeposit: number | null = null;
        if (previewResData.deposit_amount !== undefined) {
          const num = parseFloat(String(previewResData.deposit_amount));
          if (!isNaN(num)) {
            resolvedDeposit = num;
            setDepositAmount(num);
          }
        } else if (previewResData.verification?.step_1_payment !== undefined) {
          const num = parseFloat(String(previewResData.verification.step_1_payment));
          if (!isNaN(num)) {
            resolvedDeposit = num;
            setDepositAmount(num);
          }
        }

        const serverMaxRaw =
          previewResData.max_price ??
          previewResData.bookingData?.max_price ??
          previewResData.bookingData?.service_max_price;
        const parsedServerMax = serverMaxRaw !== undefined ? parseFloat(String(serverMaxRaw)) : NaN;
        if (!isNaN(parsedServerMax) && parsedServerMax > 0) {
          setMaxPrice(parsedServerMax);
        } else if (resolvedDeposit !== null && resolvedHold !== null) {
          setMaxPrice(resolvedDeposit + resolvedHold);
        }

        if (previewResData.bookingData) {
          if (previewResData.bookingData.booking_code) {
            setBookingCode(previewResData.bookingData.booking_code);
          }
          if (previewResData.bookingData.service_name) {
            setServiceName(previewResData.bookingData.service_name);
          }
        }
      }

      // Fallback to get_booking_details.php if preview failed or omitted amounts/service name
      const needsFallback =
        !previewResData?.success ||
        (previewResData.hold_amount === undefined &&
          previewResData.verification?.step_2_authorisation === undefined) ||
        (previewResData.deposit_amount === undefined &&
          previewResData.verification?.step_1_payment === undefined) ||
        !previewResData.bookingData?.service_name;

      if (needsFallback) {
        try {
          const detailsForm = new FormData();
          detailsForm.append("booking_id", String(resolvedBookingId));
          const detailsRes = await axios.post(
            `${BASE_URL}/clients/jobs/get_booking_details.php`,
            detailsForm,
            {
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "multipart/form-data",
              },
            }
          );

          const b = detailsRes.data?.booking;
          if (b) {
            if (isBookingHoldAuthorized(b, detailsRes.data)) {
              await SecureStore.setItemAsync(`hold_authorized_${resolvedBookingId}`, "true").catch(() => {});
              router.replace({
                pathname: "/user-job/[id]" as any,
                params: { id: String(resolvedBookingId), holdAuthorized: "true" },
              });
              return;
            }

            if (b.booking_code && !previewResData?.bookingData?.booking_code) {
              setBookingCode(b.booking_code);
            }
            if ((b.service_name || b.title) && !previewResData?.bookingData?.service_name) {
              setServiceName(b.service_name || b.title);
            }

            const catalogItem = b.service_id ? FIXAPLEX_SERVICE_CATALOG[String(b.service_id)] : null;
            const depRaw = b.deposit_amount ?? b.booking_deposit ?? b.deposit_fee ?? b.charges;
            const maxRaw = b.service_max_price ?? b.max_price ?? catalogItem?.max_price;

            const depVal = depRaw !== undefined ? parseFloat(String(depRaw).replace(/[^0-9.]/g, "")) : NaN;
            const maxVal = maxRaw !== undefined ? parseFloat(String(maxRaw).replace(/[^0-9.]/g, "")) : NaN;

            if (!isNaN(depVal) && previewResData?.deposit_amount === undefined && previewResData?.verification?.step_1_payment === undefined) {
              setDepositAmount(depVal);
            }
            if (!isNaN(maxVal) && maxVal > 0) {
              setMaxPrice(maxVal);
              const finalDep = !isNaN(depVal) ? depVal : depositNum;
              if (previewResData?.hold_amount === undefined && previewResData?.verification?.step_2_authorisation === undefined) {
                setHoldAmount(Math.max(0, maxVal - finalDep));
              }
            }
          }
        } catch (fallbackErr: any) {
          console.warn("[authorize_hold] get_booking_details fallback failed:", fallbackErr?.message || fallbackErr);
        }
      }
    } finally {
      setPreviewLoading(false);
    }
  }, [depositNum, resolvedBookingId, router]);

  useEffect(() => {
    fetchHoldPreview();
  }, [fetchHoldPreview]);

  // Submit authorising the card hold
  const handleAuthorizeHold = async () => {
    if (!resolvedBookingId) {
      Alert.alert("Missing Booking ID", "Unable to locate booking reference for authorisation.");
      return;
    }

    try {
      setAuthorizing(true);
      const token = await SecureStore.getItemAsync("userToken");
      if (!token) {
        Alert.alert("Session Expired", "Please log in to authorize this card hold.");
        setAuthorizing(false);
        return;
      }

      const formData = new FormData();
      formData.append("booking_id", String(resolvedBookingId));
      formData.append("action", "authorize");
      formData.append("stripe_version", "2020-08-27");
      if (customerEmail) {
        formData.append("email", customerEmail);
        formData.append("user_email", customerEmail);
      }

      const res = await axios.post(
        `${BASE_URL}/clients/jobs/authorize_hold.php`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "multipart/form-data",
          },
        }
      );

      console.log("[authorize_hold] authorize response:", res.data);

      // Handle 3DS / SCA Payment Sheet confirmation if Stripe requires action
      const payment = res.data?.payment;
      const clientSecret =
        payment?.payment_intent_client_secret ||
        payment?.client_secret ||
        res.data?.client_secret;

      if ((payment?.required || res.data?.requires_action) && clientSecret) {
        const publishableKey = payment?.publishable_key || payment?.publishableKey;
        if (publishableKey) {
          await initStripe({
            publishableKey,
            merchantIdentifier: "merchant.com.john_1050.ibb",
            urlScheme: "ibb",
          });
        }

        const { error: initError } = await initPaymentSheet({
          paymentIntentClientSecret: clientSecret,
          merchantDisplayName: "Fixaplex",
          customerId: payment?.customer_id ? String(payment.customer_id) : undefined,
          customerEphemeralKeySecret:
            payment?.ephemeral_key && String(payment.ephemeral_key).length > 0
              ? String(payment.ephemeral_key)
              : undefined,
          allowsDelayedPaymentMethods: true,
          returnURL: "ibb://stripe-redirect",
        });

        if (initError) {
          Alert.alert("Payment Error", initError.message || "Failed to initialize payment sheet.");
          return;
        }

        const { error: presentError } = await presentPaymentSheet();
        if (presentError) {
          if (presentError.code === "Canceled") {
            Alert.alert(
              "Authorisation Incomplete",
              "The card hold authorisation was cancelled. Please approve the hold so your technician can proceed."
            );
          } else {
            Alert.alert("Authorisation Failed", presentError.message || "Could not complete card hold.");
          }
          return;
        }
      }

      if (res.data && res.data.success) {
        // Save local paid & authorized flags for offline sync & speed
        await SecureStore.setItemAsync(`hold_authorized_${resolvedBookingId}`, "true").catch(() => {});
        await SecureStore.setItemAsync(`deposit_paid_${resolvedBookingId}`, "true").catch(() => {});

        const finalCode = res.data.bookingData?.booking_code || bookingCode;
        if (finalCode) {
          const clean = String(finalCode).trim().toUpperCase().replace(/\s+/g, "");
          await SecureStore.setItemAsync(`hold_authorized_${clean}`, "true").catch(() => {});
          await SecureStore.setItemAsync(`deposit_paid_${clean}`, "true").catch(() => {});
        }

        // Add / update in submitted jobs store
        addSubmittedJob({
          id: resolvedBookingId,
          bookingCode: finalCode,
          serviceId: storeServiceId,
          categoryName: serviceName,
          status: "Pending",
          depositAmount: formattedDeposit,
          depositPaid: true,
          holdAuthorized: true,
          holdAmount: formattedHold,
          createdAt: new Date().toISOString(),
        });

        const navigateToJob = () => {
          router.replace({
            pathname: "/user-job/[id]" as any,
            params: {
              id: String(resolvedBookingId),
              holdAuthorized: "true",
            },
          });
        };

        Alert.alert(
          "Pre-Authorisation Successful",
          `Your temporary card hold of €${formattedHold} has been approved. Your technician has been notified and can now proceed with the job.`,
          [{ text: "Continue", onPress: navigateToJob }],
          { cancelable: false }
        );
      } else {
        const errorMsg =
          res.data?.msg ||
          "We were unable to place the card hold. Please ensure your card has sufficient available balance.";
        Alert.alert("Authorisation Failed", errorMsg);
      }
    } catch (err: any) {
      console.error("[authorize_hold] authorization error:", err);
      const serverMsg =
        err?.response?.data?.msg ||
        err?.message ||
        "An unexpected error occurred while placing the card hold.";
      Alert.alert("Payment Network Error", serverMsg);
    } finally {
      setAuthorizing(false);
    }
  };

  const maskedCardDisplay =
    storedCard?.masked ||
    (storedCard?.last4 ? `•••• •••• •••• ${storedCard.last4}` : "•••• •••• •••• 4242");

  const brandDisplay = storedCard?.brand
    ? storedCard.brand.charAt(0).toUpperCase() + storedCard.brand.slice(1)
    : "Credit / Debit Card";

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader />
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleExitPrompt}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={22} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Authorise Card Hold</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Step Indicator Header */}
        <View style={styles.stepperContainer}>
          <View style={styles.stepItem}>
            <View style={styles.stepCircleCompleted}>
              <Ionicons name="checkmark" size={13} color="#FFFFFF" />
            </View>
            <Text style={styles.stepLabelCompleted}>Step 1 · Deposit Paid</Text>
          </View>

          <View style={styles.stepLineActive} />

          <View style={styles.stepItem}>
            <View style={styles.stepCircleActive}>
              <Text style={styles.stepCircleTextActive}>2</Text>
            </View>
            <Text style={styles.stepLabelActive}>Step 2 · Card Hold</Text>
          </View>

          <View style={styles.stepLinePending} />

          <View style={styles.stepItem}>
            <View style={styles.stepCirclePending}>
              <Text style={styles.stepCircleTextPending}>3</Text>
            </View>
            <Text style={styles.stepLabelPending}>Step 3 · In Progress</Text>
          </View>
        </View>

        {/* Hero Card: Hold Authorisation */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroIconCircle}>
              <Ionicons name="shield-checkmark" size={24} color="#0F766E" />
            </View>
            <View style={styles.heroTitles}>
              <Text style={styles.heroBadgeText}>TECHNICIAN ARRIVED · CARD PRE-AUTHORISATION</Text>
              <Text style={styles.heroMainTitle}>Hold Authorisation: €{formattedHold}</Text>
            </View>
          </View>

          <View style={styles.estimateRow}>
            <Text style={styles.estimateLabel}>Remaining Job Estimate:</Text>
            <Text style={styles.estimateValue}>€{formattedHold}</Text>
          </View>

          <Text style={styles.heroSummaryText}>
            Fixaplex holds this as a temporary security deposit for the job. Not an immediate charge.
          </Text>
        </View>

        {/* Stored Payment Method Card */}
        <View style={styles.paymentMethodCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.sectionHeaderTitle}>STORED PAYMENT METHOD</Text>
            <View style={styles.verifiedPill}>
              <Ionicons name="checkmark-circle" size={13} color="#0F766E" />
              <Text style={styles.verifiedPillText}>Saved on Stripe</Text>
            </View>
          </View>

          {previewLoading ? (
            <View style={styles.cardLoadingRow}>
              <ActivityIndicator size="small" color="#0F766E" />
              <Text style={styles.cardLoadingText}>Retrieving saved card details...</Text>
            </View>
          ) : (
            <View style={styles.cardContentRow}>
              <View style={styles.cardIconBox}>
                <FontAwesome5 name="credit-card" size={20} color="#0F766E" />
              </View>
              <View style={styles.cardTexts}>
                <Text style={styles.cardNumberText}>{maskedCardDisplay}</Text>
                <Text style={styles.cardBrandText}>{brandDisplay}</Text>
              </View>
            </View>
          )}

          <Text style={styles.cardExplainerText}>
            Automatically uses the card saved from your booking deposit. No payment sheet or re-entering card details required.
          </Text>
        </View>

        {/* Summary Breakdown Table */}
        <View style={styles.summaryTableCard}>
          <Text style={styles.sectionHeaderTitle}>CHECKOUT BREAKDOWN</Text>

          <View style={styles.tableRow}>
            <Text style={styles.tableLabel}>Maximum estimated total</Text>
            <Text style={styles.tableValueDark}>€{formattedMax}</Text>
          </View>

          <View style={styles.tableDivider} />

          <View style={styles.tableRow}>
            <View style={styles.rowWithCheck}>
              <Ionicons name="checkmark-circle" size={15} color="#1A6B6B" style={{ marginRight: 6 }} />
              <Text style={styles.tableLabel}>Step 1 · Booking deposit paid</Text>
            </View>
            <Text style={styles.tableValueGreen}>€{formattedDeposit}</Text>
          </View>

          <View style={styles.tableDivider} />

          <View style={styles.tableRow}>
            <View style={styles.rowWithCheck}>
              <Ionicons name="shield-outline" size={15} color="#1A6B6B" style={{ marginRight: 6 }} />
              <Text style={styles.tableLabelBold}>Step 2 · Balance held on card</Text>
            </View>
            <Text style={styles.tableValueTeal}>€{formattedHold}</Text>
          </View>
        </View>

        {/* Protection & Hold Policy */}
        <View style={styles.infoCard}>
          <View style={styles.infoHeaderRow}>
            <Ionicons name="information-circle-outline" size={20} color="#1A6B6B" />
            <Text style={styles.infoHeaderTitle}>How the card hold works</Text>
          </View>

          <View style={styles.bulletList}>
            <View style={styles.bulletRow}>
              <Ionicons name="checkmark-circle" size={16} color="#1A6B6B" style={styles.bulletIcon} />
              <Text style={styles.bulletText}>
                <Text style={styles.bulletBold}>Not an immediate charge: </Text>
                Only a temporary pre-authorisation hold is placed on your card right now.
              </Text>
            </View>

            <View style={styles.bulletRow}>
              <Ionicons name="checkmark-circle" size={16} color="#1A6B6B" style={styles.bulletIcon} />
              <Text style={styles.bulletText}>
                <Text style={styles.bulletBold}>Payment captured: </Text>
                pre-authorized funds are captured and released to professional if you decline the final quote after on-site inspection (call-out terms) or after job completion following your sign off.
              </Text>
            </View>

            <View style={styles.bulletRow}>
              <Ionicons name="checkmark-circle" size={16} color="#1A6B6B" style={styles.bulletIcon} />
              <Text style={styles.bulletText}>
                <Text style={styles.bulletBold}>Payment release: </Text>
                unused funds from the pre-authorized hold amount is automatically released back to your account at any instance.
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Bottom Floating Action Footer */}
      <View
        style={[
          styles.footer,
          { paddingBottom: Math.max(insets.bottom + 12, Platform.OS === "android" ? 28 : 20) },
        ]}
      >
        <TouchableOpacity
          style={[styles.primaryButton, authorizing && styles.buttonDisabled]}
          onPress={handleAuthorizeHold}
          disabled={authorizing}
          activeOpacity={0.85}
        >
          {authorizing ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <View style={styles.buttonContent}>
              <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.primaryButtonText}>
                Authorise €{formattedHold} hold
              </Text>
            </View>
          )}
        </TouchableOpacity>

        <Text style={styles.footerCaption}>
          This is a temporary card hold, not an immediate charge.
        </Text>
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
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: "Lato-Bold",
    color: "#0F172A",
    fontWeight: "700",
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
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#059669",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  stepLabelCompleted: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    color: "#059669",
  },
  stepLineActive: {
    flex: 1,
    height: 2.5,
    backgroundColor: "#1A6B6B",
    marginHorizontal: 8,
    marginBottom: 16,
  },
  stepCircleActive: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#1A6B6B",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  stepCircleTextActive: {
    color: "#FFFFFF",
    fontSize: 13,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
  },
  stepLabelActive: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    color: "#1A6B6B",
  },
  stepLinePending: {
    flex: 1,
    height: 2,
    backgroundColor: "#D0D5DD",
    marginHorizontal: 8,
    marginBottom: 16,
  },
  stepCirclePending: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#F2F4F7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  stepCircleTextPending: {
    color: "#667085",
    fontSize: 13,
    fontFamily: "Lato-Bold",
  },
  stepLabelPending: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    color: "#667085",
  },

  // Hero Card
  heroCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1.5,
    borderColor: "#5DD9D9",
    marginBottom: 14,
    shadowColor: "#1A6B6B",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  heroIconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#E8F5F5",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  heroTitles: {
    flex: 1,
  },
  heroBadgeText: {
    fontSize: 11.5,
    fontFamily: "Lato-Bold",
    color: "#1A6B6B",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  heroMainTitle: {
    fontSize: 21,
    fontFamily: "DemoOsbert-Bold",
    fontWeight: "800",
    color: "#101828",
  },
  estimateRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#E8F5F5",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#5DD9D9",
  },
  estimateLabel: {
    fontSize: 14.5,
    fontFamily: "Lato-Bold",
    color: "#1A6B6B",
  },
  estimateValue: {
    fontSize: 17,
    fontFamily: "Lato-Bold",
    fontWeight: "800",
    color: "#1A6B6B",
  },
  heroSummaryText: {
    fontSize: 13.5,
    fontFamily: "Lato",
    color: "#667085",
    lineHeight: 20,
  },

  // Stored Payment Method Card
  paymentMethodCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#D0D5DD",
    marginBottom: 14,
  },
  cardHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionHeaderTitle: {
    fontSize: 12.5,
    fontFamily: "Lato-Bold",
    color: "#101828",
    letterSpacing: 0.5,
  },
  verifiedPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E8F5F5",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  verifiedPillText: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
    color: "#1A6B6B",
  },
  cardLoadingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    gap: 10,
  },
  cardLoadingText: {
    fontSize: 14,
    fontFamily: "Lato-Bold",
    color: "#64748B",
  },
  cardContentRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F2F4F7",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D0D5DD",
    marginBottom: 10,
  },
  cardIconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#E8F5F5",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  cardTexts: {
    flex: 1,
  },
  cardNumberText: {
    fontSize: 16.5,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#101828",
    letterSpacing: 1,
    marginBottom: 2,
  },
  cardBrandText: {
    fontSize: 13,
    fontFamily: "Lato-Bold",
    color: "#667085",
  },
  cardExplainerText: {
    fontSize: 13,
    fontFamily: "Lato",
    color: "#667085",
    lineHeight: 18,
  },

  // Summary Table Card
  summaryTableCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#D0D5DD",
    marginBottom: 14,
  },
  tableRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
  },
  tableLabel: {
    fontSize: 14,
    fontFamily: "Lato",
    color: "#667085",
  },
  tableLabelBold: {
    fontSize: 14,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#101828",
  },
  tableValueDark: {
    fontSize: 15.5,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#101828",
  },
  tableValueGreen: {
    fontSize: 15.5,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#059669",
  },
  tableValueTeal: {
    fontSize: 16.5,
    fontFamily: "Lato-Bold",
    fontWeight: "800",
    color: "#1A6B6B",
  },
  tableDivider: {
    height: 1,
    backgroundColor: "#F1F5F9",
  },
  rowWithCheck: {
    flexDirection: "row",
    alignItems: "center",
  },

  // Info Card
  infoCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 20,
  },
  infoHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  infoHeaderTitle: {
    fontSize: 15.5,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#0F172A",
  },
  bulletList: {
    gap: 12,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  bulletIcon: {
    marginTop: 2,
    marginRight: 10,
  },
  bulletText: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: "Lato",
    color: "#1E293B",
    lineHeight: 19,
  },
  bulletBold: {
    fontFamily: "Lato-Bold",
    fontWeight: "700",
    color: "#0F172A",
  },

  // Footer Button
  footer: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  primaryButton: {
    backgroundColor: "#1A6B6B",
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#1A6B6B",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    elevation: 3,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16.5,
    fontFamily: "Lato-Bold",
    fontWeight: "700",
  },
  footerCaption: {
    fontSize: 12.5,
    fontFamily: "Lato-Bold",
    color: "#475569",
    textAlign: "center",
    marginTop: 8,
  },
});
