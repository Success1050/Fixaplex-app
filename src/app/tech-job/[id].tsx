import { Ionicons } from "@expo/vector-icons";
import axios from "axios";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BASE_URL, IMAGE_BASE_URL } from "../../config/api";
import { CATEGORY_CODE_TO_ID, getServicePriceRange } from "../../utils/serviceCatalog";
import BrandHeader from "../../components/BrandHeader";
import {
  hasHoldApprovedNotification,
  isBookingHoldAuthorized,
  isBookingHoldExplicitlyPending,
} from "../../utils/paymentStatus";

export default function TechJobDetails() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, assignment_id: paramAssignmentId, booking_id: paramBookingId } = useLocalSearchParams();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [details, setDetails] = useState<any>(null);
  const [servicePriceRange, setServicePriceRange] = useState<string | null>(null);

  const [actionLoading, setActionLoading] = useState(false);
  const [rejectModalVisible, setRejectModalVisible] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [zoomModalVisible, setZoomModalVisible] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  // Additional quote modal states (POST /technicians/jobs/submit_additional_quote.php)
  const [addQuoteModalVisible, setAddQuoteModalVisible] = useState(false);
  const [additionalAmount, setAdditionalAmount] = useState("");
  const [additionalDescription, setAdditionalDescription] = useState("");

  // Withdraw quote modal states (POST /technicians/jobs/withdraw_additional_quote.php)
  const [withdrawModalVisible, setWithdrawModalVisible] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState("");
  const [selectedQuoteIdForWithdraw, setSelectedQuoteIdForWithdraw] = useState<number | string | null>(null);
  const [declinedNotifRecord, setDeclinedNotifRecord] = useState<any | null>(null);
  const [holdApprovedFromNotif, setHoldApprovedFromNotif] = useState(false);
  const prevHoldAuthorizedRef = useRef<boolean | null>(null);
  const hasAlertedHoldSuccessRef = useRef(false);

  const fetchJobDetails = async (silent = false) => {
    try {
      const token = await SecureStore.getItemAsync('userToken');
      if (!token) return;

      let resolvedBookingId = (paramBookingId ? String(paramBookingId) : "") || (id as string);
      if (id && isNaN(Number(id))) {
        try {
          const jobsRes = await axios.post(`${BASE_URL}/technicians/jobs/get_jobs.php`, {}, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (jobsRes.data?.success && Array.isArray(jobsRes.data.bookings)) {
            const match = jobsRes.data.bookings.find((b: any) =>
              String(b.booking_code || '').toUpperCase() === String(id).toUpperCase() ||
              String(b.booking_id || b.id) === String(id)
            );
            if (match) {
              resolvedBookingId = String(match.booking_id || match.id);
            }
          }
        } catch (e) { }
      }

      const formData = new FormData();
      formData.append('booking_id', resolvedBookingId);

      let res = await axios.post(`${BASE_URL}/technicians/jobs/get_booking_details.php`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      // Fallback: if id was an assignment_id from pending_bookings on home screen
      if (!res.data?.success) {
        try {
          const homeRes = await axios.post(`${BASE_URL}/technicians/home/jobs.php`, {}, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (homeRes.data?.success) {
            const allList = [
              ...(homeRes.data.pending_bookings || []),
              ...(homeRes.data.bookings || [])
            ];
            const matchedJob = allList.find((j: any) =>
              String(j.assignment_id) === String(id) ||
              String(j.id) === String(id) ||
              String(j.booking_id) === String(id)
            );
            if (matchedJob?.booking_id && String(matchedJob.booking_id) !== String(resolvedBookingId)) {
              const retryForm = new FormData();
              retryForm.append('booking_id', String(matchedJob.booking_id));
              res = await axios.post(`${BASE_URL}/technicians/jobs/get_booking_details.php`, retryForm, {
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'multipart/form-data'
                }
              });
            }
          }
        } catch (e) { }
      }

      if (res.data && res.data.success) {
        setDetails(res.data);
        console.log("tech job get_booking_details response:", res.data);

        // Check notifications for declined additional quotes and customer pre-authorisation approval
        try {
          const notifRes = await axios.post(`${BASE_URL}/technicians/notifications/get_notifications.php`, {}, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (notifRes.data?.success && Array.isArray(notifRes.data.notifications)) {
            const bCode = res.data.booking?.booking_code;
            if (hasHoldApprovedNotification(notifRes.data.notifications, resolvedBookingId, bCode)) {
              setHoldApprovedFromNotif(true);
            }
            const matchNotif = notifRes.data.notifications.find((n: any) => {
              const combined = `${n.title || ''} ${n.message || ''}`.toLowerCase();
              const isMatch =
                (n.booking_id && String(n.booking_id) === String(resolvedBookingId)) ||
                (bCode && combined.includes(bCode.toLowerCase())) ||
                combined.includes(String(resolvedBookingId).toLowerCase());
              const isDeclined = combined.includes("declined") || combined.includes("rejected");
              const isAdditional = combined.includes("additional") || combined.includes("extra");
              return isMatch && isDeclined && isAdditional;
            });
            if (matchNotif) {
              const amtMatch = matchNotif.message?.match(/€\s*([\d.]+)/) || matchNotif.message?.match(/EUR\s*([\d.]+)/);
              setDeclinedNotifRecord({
                amount: amtMatch ? amtMatch[1] : undefined,
                reason: matchNotif.title,
                decline_reason: matchNotif.message,
                declined_at: matchNotif.date_added || matchNotif.created_at
              });
            }
          }
        } catch (e) { }

        const b = res.data.booking || {};

        // Immediate catalog lookup by service name, id, or booking code
        const catalogRange = getServicePriceRange(
          b.service_id,
          b.service_name || b.title,
          b.booking_code
        );
        if (catalogRange) {
          setServicePriceRange(catalogRange);
        }

        const hasDirectRange =
          b.price_range ||
          b.service_price_range ||
          b.priceRange ||
          b.range ||
          b.price_estimate ||
          b.estimated_range ||
          res.data.price_range ||
          res.data.service_price_range ||
          res.data.price_estimate;

        const hasMinMax =
          (b.service_min_price && b.service_max_price) ||
          (b.min_price && b.max_price) ||
          (res.data.service_min_price && res.data.service_max_price) ||
          (res.data.min_price && res.data.max_price);

        if (!hasDirectRange && !hasMinMax) {
          try {
            // Determine category from booking or code
            let categoryId = b.category_id;
            if (!categoryId && b.booking_code) {
              const codeMatch = String(b.booking_code).match(/FP-([A-Z]{3})/i);
              if (codeMatch && codeMatch[1]) {
                categoryId = CATEGORY_CODE_TO_ID[codeMatch[1].toUpperCase()];
              }
            }

            const catListToTry = categoryId ? [categoryId] : [4, 1, 2, 3];
            for (const catId of catListToTry) {
              const catFormData = new FormData();
              catFormData.append("category", String(catId));
              const catRes = await axios.post(`${BASE_URL}/clients/home/category_services.php`, catFormData, {
                headers: { 'Content-Type': 'multipart/form-data' }
              });

              const list = Array.isArray(catRes.data) ? catRes.data : (catRes.data?.categories || catRes.data?.sub_categories || []);
              let foundMatch: any = null;
              for (const sub of list) {
                const sMatch = (sub.services || []).find((s: any) =>
                  (b.service_id && String(s.id) === String(b.service_id)) ||
                  (b.service_name && s.name && s.name.toLowerCase().trim() === b.service_name.toLowerCase().trim()) ||
                  (b.title && s.name && s.name.toLowerCase().trim() === b.title.toLowerCase().trim())
                );
                if (sMatch) {
                  foundMatch = sMatch;
                  break;
                }
              }

              if (foundMatch && foundMatch.min_price && foundMatch.max_price) {
                setServicePriceRange(`€${foundMatch.min_price} - €${foundMatch.max_price}`);
                break;
              }
            }
          } catch (e) {
            console.warn("Could not fetch category services for price range fallback:", e);
          }
        }
      } else {
        if (!silent) {
          Alert.alert("Error", res.data?.msg || "Could not fetch job details");
        }
      }
    } catch (err) {
      console.error("Failed to fetch tech job details:", err);
      if (!silent) {
        Alert.alert("Error", "A network error occurred.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (id) {
      fetchJobDetails();
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      fetchJobDetails(true);
      const pollInterval = setInterval(() => {
        fetchJobDetails(true);
      }, 5000);
      return () => clearInterval(pollInterval);
    }, [id])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchJobDetails();
  }, [id]);

  const getAssignmentId = () => {
    if (paramAssignmentId) return paramAssignmentId;
    const tech = details?.assignedTechs?.find((t: any) => t.user_status == 1 || t.client_confirmed == 1 || t.client_confirmed === true) || details?.assignedTechs?.[0];
    return tech?.id || tech?.assignment_id || details?.booking?.assignment_id || details?.booking?.id || id;
  };

  const handleAcceptJob = async () => {
    const assignmentId = getAssignmentId();
    try {
      setActionLoading(true);
      const token = await SecureStore.getItemAsync('userToken');
      const formData = new FormData();
      formData.append('assignment_id', String(assignmentId));

      const res = await axios.post(`${BASE_URL}/technicians/jobs/accept_job.php`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      if (res.data?.success) {
        Alert.alert("Success", res.data?.msg || "Job accepted!");
        fetchJobDetails();
      } else {
        Alert.alert("Error", res.data?.msg || "Failed to accept job.");
      }
    } catch (err) {
      console.error(err);
      Alert.alert("Error", "Network error occurred.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleRejectJob = async () => {
    if (!rejectReason.trim()) {
      Alert.alert("Error", "Please provide a reason.");
      return;
    }

    const assignmentId = getAssignmentId();
    try {
      setActionLoading(true);
      const token = await SecureStore.getItemAsync('userToken');
      const formData = new FormData();
      formData.append('assignment_id', String(assignmentId));
      formData.append('reason', rejectReason.trim());

      const res = await axios.post(`${BASE_URL}/technicians/jobs/reject_job.php`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      if (res.data?.success) {
        Alert.alert("Success", res.data?.msg || "Job rejected.");
        setRejectModalVisible(false);
        router.back();
      } else {
        Alert.alert("Error", res.data?.msg || "Failed to reject job.");
      }
    } catch (err) {
      console.error(err);
      Alert.alert("Error", "Network error occurred.");
    } finally {
      setActionLoading(false);
    }
  };

  // POST /technicians/jobs/change_job_status.php
  // Allowed transitions: status 5 from 2 (after client confirmation) and status 6 from 5
  const handleChangeStatus = async (newStatus: number) => {
    const assignmentId = getAssignmentId();
    try {
      setActionLoading(true);
      const token = await SecureStore.getItemAsync('userToken');
      const formData = new FormData();
      formData.append('assignment_id', String(assignmentId));
      formData.append('status', newStatus.toString());

      const res = await axios.post(`${BASE_URL}/technicians/jobs/change_job_status.php`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      if (res.data?.success) {
        if (newStatus === 6) {
          Alert.alert(
            "Arrived On-Site",
            "You have been marked as Arrived. The customer has been notified to approve the temporary card pre-authorisation hold."
          );
        } else {
          Alert.alert("Success", res.data?.msg || "Status updated!");
        }
        fetchJobDetails();
      } else {
        Alert.alert("Status Update", res.data?.msg || "Failed to update status.");
      }
    } catch (err: any) {
      console.error(err);
      Alert.alert("Error", err.response?.data?.msg || "Network error occurred.");
    } finally {
      setActionLoading(false);
    }
  };

  // POST /technicians/jobs/submit_additional_quote.php
  const handleSubmitAdditionalQuote = async () => {
    const parsedAmount = parseFloat(additionalAmount.trim());
    if (isNaN(parsedAmount) || parsedAmount < 0.5) {
      Alert.alert("Invalid Amount", "Please enter a valid extra amount (minimum €0.50).");
      return;
    }
    if (!additionalDescription.trim()) {
      Alert.alert("Description Required", "Please provide a description of the additional work required.");
      return;
    }

    const assignmentId = getAssignmentId();
    try {
      setActionLoading(true);
      const token = await SecureStore.getItemAsync('userToken');
      const formData = new FormData();
      formData.append('assignment_id', String(assignmentId));
      formData.append('amount', String(parsedAmount));
      formData.append('description', additionalDescription.trim());

      const res = await axios.post(`${BASE_URL}/technicians/jobs/submit_additional_quote.php`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      if (res.data?.success) {
        Alert.alert("Success", res.data?.msg || "Additional quote submitted to client!");
        setAddQuoteModalVisible(false);
        setAdditionalAmount("");
        setAdditionalDescription("");
        fetchJobDetails();
      } else {
        Alert.alert("Error", res.data?.msg || "Failed to submit additional quote.");
      }
    } catch (err: any) {
      console.error(err);
      Alert.alert("Error", err.response?.data?.msg || "Network error occurred.");
    } finally {
      setActionLoading(false);
    }
  };

  // POST /technicians/jobs/withdraw_additional_quote.php
  const handleWithdrawAdditionalQuote = async () => {
    if (!selectedQuoteIdForWithdraw) return;

    try {
      setActionLoading(true);
      const token = await SecureStore.getItemAsync('userToken');
      const formData = new FormData();
      formData.append('quote_id', String(selectedQuoteIdForWithdraw));
      if (withdrawReason.trim()) {
        formData.append('reason', withdrawReason.trim());
      }

      const res = await axios.post(`${BASE_URL}/technicians/jobs/withdraw_additional_quote.php`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      if (res.data?.success) {
        Alert.alert("Success", res.data?.msg || "Additional quote withdrawn successfully.");
        setWithdrawModalVisible(false);
        setWithdrawReason("");
        setSelectedQuoteIdForWithdraw(null);
        fetchJobDetails();
      } else {
        Alert.alert("Error", res.data?.msg || "Failed to withdraw quote.");
      }
    } catch (err: any) {
      console.error(err);
      Alert.alert("Error", err.response?.data?.msg || "Network error occurred.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleGoToComplete = () => {
    const assignmentId = getAssignmentId();
    router.push({
      pathname: "/tech-job/complete",
      params: {
        assignment_id: assignmentId,
        title: details?.booking?.service_name || details?.booking?.title,
        price: details?.booking?.booking_charges
      }
    });
  };

  const handleGoToAdjustPrice = () => {
    const assignmentId = getAssignmentId();
    const resolvedBookingId = details?.booking?.booking_id || details?.booking?.id || id;
    router.push({
      pathname: "/tech-job/adjust-price",
      params: {
        assignment_id: assignmentId,
        booking_id: resolvedBookingId,
        current_status: String(details?.booking?.status ?? ""),
        base_price: details?.booking?.booking_charges,
        price_range: getPriceRange() || "",
        service_name: details?.booking?.service_name || details?.booking?.title || "",
        service_id: details?.booking?.service_id || ""
      }
    });
  };

  const detailBooking = details?.booking;
  const isHoldAuthorized =
    isBookingHoldAuthorized(detailBooking, details) || holdApprovedFromNotif;
  const isHoldExplicitlyPending =
    !isHoldAuthorized && isBookingHoldExplicitlyPending(detailBooking, details);

  useEffect(() => {
    const statusNum = Number(detailBooking?.status);
    if (statusNum === 6 || statusNum === 7) {
      if (
        prevHoldAuthorizedRef.current === false &&
        isHoldAuthorized &&
        !hasAlertedHoldSuccessRef.current
      ) {
        hasAlertedHoldSuccessRef.current = true;
        Alert.alert(
          "Pre-Authorisation Successful",
          "The customer has approved the temporary card pre-authorisation hold. You can now proceed with submitting your final quote and moving the job to In Progress."
        );
      }
      prevHoldAuthorizedRef.current = isHoldAuthorized;
    } else {
      prevHoldAuthorizedRef.current = isHoldAuthorized;
    }
  }, [isHoldAuthorized, detailBooking?.status]);

  if (loading && !refreshing) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#1A6B6B" />
      </SafeAreaView>
    );
  }

  if (!details || !details.booking) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <Text style={styles.errorText}>Job details not found.</Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>Go Back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const { booking, images, completion_images, assignedTechs } = details;
  const isPending = Number(booking.status) === 1;
  const myTechRecord = assignedTechs?.find((t: any) => t.user_status == 1 || t.client_confirmed == 1 || t.client_confirmed === true) || assignedTechs?.[0];
  const isClientConfirmed = Boolean(
    booking?.client_confirmed == 1 ||
    booking?.client_confirmed === true ||
    myTechRecord?.client_confirmed == 1 ||
    myTechRecord?.client_confirmed === true ||
    String(myTechRecord?.user_status) === "1"
  );

  const activeAddQuote =
    details?.additional_quote ||
    (Array.isArray(details?.additional_quotes) ? details.additional_quotes[0] : null) ||
    (details?.quote?.type === 'additional' ? details.quote : null);

  const hasPendingAddQuote = Boolean(
    activeAddQuote && (
      String(activeAddQuote.status).toLowerCase() === 'pending' ||
      activeAddQuote.status === 0 ||
      activeAddQuote.status === '0'
    )
  );

  const serverDeclinedQuote =
    details?.declined_additional_quote ||
    details?.declined_quote ||
    (Array.isArray(details?.additional_quotes)
      ? details.additional_quotes.find((q: any) => String(q.status) === '2' || String(q.status).toLowerCase() === 'declined' || String(q.status).toLowerCase() === 'rejected')
      : null) ||
    (activeAddQuote &&
      (String(activeAddQuote.status) === '2' || String(activeAddQuote.status).toLowerCase() === 'declined' || String(activeAddQuote.status).toLowerCase() === 'rejected')
      ? activeAddQuote
      : null);

  const declinedQuoteRecord = serverDeclinedQuote ? {
    amount: serverDeclinedQuote.amount || serverDeclinedQuote.quote_amount,
    reason: serverDeclinedQuote.reason || serverDeclinedQuote.description || serverDeclinedQuote.quote_reason,
    decline_reason: serverDeclinedQuote.decline_reason || serverDeclinedQuote.client_decline_reason || "Declined by client",
    declined_at: serverDeclinedQuote.declined_at || serverDeclinedQuote.updated_at
  } : declinedNotifRecord ? {
    amount: declinedNotifRecord.amount || activeAddQuote?.amount,
    reason: activeAddQuote?.reason || activeAddQuote?.description || "Additional work requested",
    decline_reason: declinedNotifRecord.decline_reason,
    declined_at: declinedNotifRecord.declined_at
  } : null;

  const getImageUrl = (url: string) => {
    if (!url) return '';
    return url.startsWith('http') ? url : `${IMAGE_BASE_URL}/${url}`;
  };

  const getStatusStyle = (statusNum: number | string) => {
    const s = Number(statusNum);
    switch (s) {
      case 0: return { bg: '#f3f4f6', text: '#6b7280', label: 'Pending' };
      case 1: return { bg: '#fef3c7', text: '#D97706', label: 'Pending Acceptance' };
      case 2:
        return isClientConfirmed
          ? { bg: '#d1fae5', text: '#059669', label: 'Client Confirmed' }
          : { bg: '#fef3c7', text: '#D97706', label: 'Waiting for Client' };
      case 5: return { bg: '#e0e7ff', text: '#4338ca', label: 'On My Way' };
      case 6: return { bg: '#dcfce7', text: '#15803d', label: 'Arrived' };
      case 7: return { bg: '#fef3c7', text: '#D97706', label: 'Price Review' };
      case 3: return { bg: '#1A6B6B', text: '#ffffff', label: 'Work In Progress' };
      case 8: return { bg: '#fef3c7', text: '#D97706', label: 'Awaiting Sign-Off' };
      case 4: return { bg: '#10b981', text: '#ffffff', label: 'Completed' };
      case -1: return { bg: '#fee2e2', text: '#DC2626', label: 'Cancelled' };
      default: return { bg: '#e5e7eb', text: '#4b5563', label: `Status ${s}` };
    }
  };

  const statusStyle = getStatusStyle(booking.status);

  const getPriceRange = () => {
    // 1. Direct price_range string
    const directRange =
      booking?.price_range ||
      booking?.service_price_range ||
      booking?.priceRange ||
      booking?.range ||
      details?.price_range ||
      details?.service_price_range;

    if (directRange && typeof directRange === "string" && directRange.trim()) {
      const trimmed = directRange.trim();
      if (trimmed.startsWith("€")) return trimmed;
      if (trimmed.includes("-")) {
        const parts = trimmed.split("-").map(p => p.trim().replace(/^€/, ""));
        return `€${parts[0]} - €${parts[1]}`;
      }
      return `€${trimmed}`;
    }

    // 2. Min and max fields
    const min =
      booking?.service_min_price ??
      booking?.min_price ??
      booking?.price_min ??
      booking?.service_min ??
      details?.service_min_price ??
      details?.min_price ??
      details?.price_min ??
      booking?.service?.min_price ??
      details?.service?.min_price;

    const max =
      booking?.service_max_price ??
      booking?.max_price ??
      booking?.price_max ??
      booking?.service_max ??
      details?.service_max_price ??
      details?.max_price ??
      details?.price_max ??
      booking?.service?.max_price ??
      details?.service?.max_price;

    if (
      min !== undefined &&
      min !== null &&
      max !== undefined &&
      max !== null &&
      String(min).trim() !== "" &&
      String(max).trim() !== ""
    ) {
      const cleanMin = String(min).replace("€", "").trim();
      const cleanMax = String(max).replace("€", "").trim();
      return `€${cleanMin} - €${cleanMax}`;
    }

    // 3. Fallback from service catalog lookup
    const catalogLookup = getServicePriceRange(
      booking?.service_id,
      booking?.service_name || booking?.title,
      booking?.booking_code
    );
    if (catalogLookup) {
      return catalogLookup;
    }

    // 4. Fallback from category services fetch
    if (servicePriceRange) {
      return servicePriceRange;
    }

    if (min !== undefined && min !== null && String(min).trim() !== "") {
      const cleanMin = String(min).replace("€", "").trim();
      return `From €${cleanMin}`;
    }

    if (booking?.booking_charges) {
      return `€${booking.booking_charges}`;
    }

    return null;
  };

  const priceRange = getPriceRange();

  const bottomBarStyle = [
    styles.bottomActions,
    { paddingBottom: Math.max(insets.bottom + 20, Platform.OS === "android" ? 64 : 24) },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color="#1f2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Job Details</Text>
        <TouchableOpacity style={styles.backButton} onPress={() => fetchJobDetails(false)}>
          <Ionicons name="refresh" size={20} color="#1A6B6B" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={["#1A6B6B"]}
            tintColor="#1A6B6B"
          />
        }
      >

        {/* Main Info Card */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.bookingCode}>{booking.booking_code || `ID: ${booking.booking_id || booking.id}`}</Text>
            <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
              <Text style={[styles.statusText, { color: statusStyle.text }]}>{statusStyle.label}</Text>
            </View>
          </View>

          <Text style={styles.serviceTitle}>{booking.service_name || booking.title || "Service Request"}</Text>

          {priceRange ? (
            <Text style={styles.priceText}>Price Range: {priceRange}</Text>
          ) : booking.booking_charges ? (
            <Text style={styles.priceText}>Price Range: €{booking.booking_charges}</Text>
          ) : null}
          {myTechRecord?.amount_paid &&
            parseFloat(myTechRecord.amount_paid) > 0 &&
            Number(booking.status) >= 7 ? (
            <Text style={[styles.priceText, { color: '#059669', fontSize: 16, marginTop: 4 }]}>
              Final Quote Submitted: €{myTechRecord.amount_paid}
            </Text>
          ) : null}

          <View style={styles.divider} />

          <View style={styles.infoRow}>
            <View style={styles.iconCircle}>
              <Ionicons name="calendar-outline" size={18} color="#1A6B6B" />
            </View>
            <View style={styles.infoTextContainer}>
              <Text style={styles.infoLabel}>Date</Text>
              <Text style={styles.infoValue}>{booking.booking_date || booking.date_added || "ASAP"}</Text>
            </View>
          </View>

          {booking.address ? (
            <View style={styles.infoRow}>
              <View style={styles.iconCircle}>
                <Ionicons name="location-outline" size={18} color="#1A6B6B" />
              </View>
              <View style={styles.infoTextContainer}>
                <Text style={styles.infoLabel}>Address</Text>
                <Text style={styles.infoValue}>{booking.address}</Text>
              </View>
            </View>
          ) : null}

          {booking.notes ? (
            <View style={styles.infoRow}>
              <View style={styles.iconCircle}>
                <Ionicons name="document-text-outline" size={18} color="#1A6B6B" />
              </View>
              <View style={styles.infoTextContainer}>
                <Text style={styles.infoLabel}>Client's Notes</Text>
                <Text style={styles.infoValue}>{booking.notes}</Text>
              </View>
            </View>
          ) : null}
        </View>

        {/* Status Notices */}
        {Number(booking.status) === 2 && !isClientConfirmed && (
          <View style={styles.noticeBox}>
            <View style={styles.noticeHeaderRow}>
              <Ionicons name="time-outline" size={20} color="#b45309" />
              <Text style={styles.noticeTitle}>Awaiting Client Confirmation</Text>
            </View>
            <Text style={styles.noticeText}>
              The client has not confirmed you yet. Please wait for their confirmation before tapping "On My Way".
            </Text>
          </View>
        )}

        {Number(booking.status) === 5 && (
          <View style={[styles.noticeBox, { backgroundColor: "#EEF2FF", borderColor: "#C7D2FE" }]}>
            <View style={styles.noticeHeaderRow}>
              <Ionicons name="navigate-circle-outline" size={20} color="#4338CA" />
              <Text style={[styles.noticeTitle, { color: "#3730A3" }]}>Journey In Progress</Text>
            </View>
            <Text style={[styles.noticeText, { color: "#312E81" }]}>
              You are on your way to the client's location. Tap "Tap when Arrived" below once you reach the destination.
            </Text>
          </View>
        )}

        {Number(booking.status) === 6 && (
          isHoldAuthorized ? (
            <View style={[styles.noticeBox, { backgroundColor: "#F0FDF4", borderColor: "#86EFAC" }]}>
              <View style={styles.noticeHeaderRow}>
                <Ionicons name="shield-checkmark" size={22} color="#15803D" />
                <Text style={[styles.noticeTitle, { color: "#166534" }]}>Pre-Authorisation Successful</Text>
              </View>
              <Text style={[styles.noticeText, { color: "#14532D" }]}>
                The customer's temporary card pre-authorisation hold has been approved! You can now submit your final quote and proceed to Work In Progress.
              </Text>
            </View>
          ) : (
            <View style={styles.noticeBox}>
              <View style={styles.noticeHeaderRow}>
                <Ionicons name="time-outline" size={20} color="#D97706" />
                <Text style={styles.noticeTitle}>Arrived · Awaiting Customer Pre-Authorisation</Text>
              </View>
              <Text style={styles.noticeText}>
                You have arrived on-site. The customer has been notified to approve the temporary card pre-authorisation hold. This page will update automatically once approved.
              </Text>
              <TouchableOpacity
                style={styles.checkHoldBtn}
                onPress={() => fetchJobDetails(false)}
                activeOpacity={0.8}
              >
                <Ionicons name="refresh" size={14} color="#92400E" style={{ marginRight: 6 }} />
                <Text style={styles.checkHoldBtnText}>Check Status</Text>
              </TouchableOpacity>
            </View>
          )
        )}

        {Number(booking.status) === 7 && (
          <View style={styles.quoteStatusBox}>
            <View style={styles.quoteStatusHeaderRow}>
              <Ionicons name="time-outline" size={22} color="#b45309" />
              <Text style={styles.quoteStatusTitle}>Price Review Phase</Text>
            </View>
            {isHoldAuthorized && (
              <View style={styles.holdApprovedPill}>
                <Ionicons name="shield-checkmark" size={14} color="#15803D" style={{ marginRight: 5 }} />
                <Text style={styles.holdApprovedPillText}>Pre-Authorisation Successful</Text>
              </View>
            )}
            <Text style={styles.quoteStatusText}>
              {isHoldAuthorized
                ? "Your final quote has been submitted. Customer's card pre-authorisation hold is approved — waiting for final quote acceptance to start Work In Progress."
                : "Your final quote has been submitted. Waiting for the client to review and authorize the balance hold."}
            </Text>
          </View>
        )}

        {Number(booking.status) === 3 && (
          <View style={[styles.noticeBox, { backgroundColor: "#F0FDFA", borderColor: "#99F6E4" }]}>
            <View style={styles.noticeHeaderRow}>
              <Ionicons name="hammer-outline" size={20} color="#1A6B6B" />
              <Text style={[styles.noticeTitle, { color: "#115E59" }]}>Work In Progress</Text>
            </View>
            <Text style={[styles.noticeText, { color: "#134E48" }]}>
              Work is underway. If additional work is discovered, tap "Quote Extra Work" below. When Job Completed, tap "Mark As Complete" button.
            </Text>
          </View>
        )}

        {/* Pending Additional Quote Card (while at status 3) */}
        {activeAddQuote && hasPendingAddQuote && (
          <View style={styles.quoteStatusBox}>
            <View style={styles.quoteStatusHeaderRow}>
              <Ionicons name="document-attach-outline" size={22} color="#b45309" />
              <Text style={styles.quoteStatusTitle}>
                Additional Work Quote (Pending Client Approval)
              </Text>
            </View>
            <Text style={styles.quoteDetailText}>
              Extra Amount: <Text style={{ fontFamily: "Lato-Bold" }}>€{activeAddQuote.amount}</Text>
            </Text>
            {activeAddQuote.reason || activeAddQuote.description ? (
              <Text style={styles.quoteStatusText}>
                {activeAddQuote.reason || activeAddQuote.description}
              </Text>
            ) : null}
            <View style={{ marginTop: 12, flexDirection: "row", justifyContent: "flex-end" }}>
              <TouchableOpacity
                style={styles.withdrawBtn}
                onPress={() => {
                  setSelectedQuoteIdForWithdraw(activeAddQuote.quote_id || activeAddQuote.id);
                  setWithdrawModalVisible(true);
                }}
                disabled={actionLoading}
              >
                <Ionicons name="close-circle-outline" size={16} color="#DC2626" style={{ marginRight: 4 }} />
                <Text style={styles.withdrawBtnText}>Withdraw Quote</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Declined Additional Work Section (For Record Purposes - Issue 4) */}
        {declinedQuoteRecord && (
          <View style={styles.declinedRecordBox}>
            <View style={styles.declinedRecordHeaderRow}>
              <Ionicons name="close-circle" size={22} color="#DC2626" />
              <View style={{ flex: 1 }}>
                <View style={styles.declinedTag}>
                  <Text style={styles.declinedTagText}>ADDITIONAL WORK DECLINED</Text>
                </View>
                <Text style={styles.declinedRecordTitle}>Quote Declined by Client</Text>
              </View>
            </View>

            {declinedQuoteRecord.amount ? (
              <Text style={styles.declinedDetailText}>
                Quoted Extra Amount: <Text style={{ fontFamily: "Lato-Bold", color: "#DC2626" }}>€{declinedQuoteRecord.amount}</Text>
              </Text>
            ) : null}

            {declinedQuoteRecord.reason ? (
              <View style={styles.declinedReasonBox}>
                <Text style={styles.declinedReasonLabel}>Work Described:</Text>
                <Text style={styles.declinedReasonText}>{declinedQuoteRecord.reason}</Text>
              </View>
            ) : null}

            {declinedQuoteRecord.decline_reason ? (
              <View style={[styles.declinedReasonBox, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
                <Text style={[styles.declinedReasonLabel, { color: '#991B1B' }]}>Client / Record Note:</Text>
                <Text style={[styles.declinedReasonText, { color: '#7F1D1D' }]}>{declinedQuoteRecord.decline_reason}</Text>
              </View>
            ) : null}

            <Text style={styles.declinedNoticeFooter}>
              <Ionicons name="information-circle-outline" size={13} color="#991B1B" /> The client declined this additional work quote. Please proceed with and complete only the originally agreed scope.
            </Text>
          </View>
        )}

        {Number(booking.status) === 8 && (
          <View style={styles.quoteStatusBox}>
            <View style={styles.quoteStatusHeaderRow}>
              <Ionicons name="shield-checkmark-outline" size={22} color="#b45309" />
              <Text style={styles.quoteStatusTitle}>Awaiting Client Sign-Off</Text>
            </View>
            <Text style={styles.quoteStatusText}>
              Work completed and completion photos submitted. Waiting for the client or admin to sign off and release payment in full.
            </Text>
          </View>
        )}

        {Number(booking.status) === 4 && (
          <View style={[styles.noticeBox, { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0" }]}>
            <View style={styles.noticeHeaderRow}>
              <Ionicons name="checkmark-done-circle" size={22} color="#15803D" />
              <Text style={[styles.noticeTitle, { color: "#166534" }]}>Job Completed</Text>
            </View>
            <Text style={[styles.noticeText, { color: "#14532D" }]}>
              This job has been signed off and payment has been captured in full.
            </Text>
          </View>
        )}

        {Number(booking.status) === -1 && (
          <View style={[styles.noticeBox, { backgroundColor: "#FEF2F2", borderColor: "#FECACA" }]}>
            <View style={styles.noticeHeaderRow}>
              <Ionicons name="close-circle-outline" size={22} color="#DC2626" />
              <Text style={[styles.noticeTitle, { color: "#991B1B" }]}>Job Cancelled</Text>
            </View>
            <Text style={[styles.noticeText, { color: "#7F1D1D" }]}>
              This booking has been cancelled or rejected.
            </Text>
          </View>
        )}

        {/* Problem Photos */}
        {images && images.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Problem Photos</Text>
            <View style={styles.photosGrid}>
              {images.map((img: any, idx: number) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.photoWrapper}
                  onPress={() => {
                    setSelectedImage(getImageUrl(typeof img === 'string' ? img : img.url));
                    setZoomModalVisible(true);
                  }}
                >
                  <Image source={{ uri: getImageUrl(typeof img === 'string' ? img : img.url) }} style={styles.galleryImage} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* Completion Photos */}
        {completion_images && completion_images.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Completion Photos</Text>
            <View style={styles.photosGrid}>
              {completion_images.map((img: any, idx: number) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.photoWrapper}
                  onPress={() => {
                    setSelectedImage(getImageUrl(typeof img === 'string' ? img : img.url));
                    setZoomModalVisible(true);
                  }}
                >
                  <Image source={{ uri: getImageUrl(typeof img === 'string' ? img : img.url) }} style={styles.galleryImage} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

      </ScrollView>

      {/* Sticky Bottom Actions by Status */}
      {isPending && (
        <View style={bottomBarStyle}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.rejectBtn]}
            onPress={() => setRejectModalVisible(true)}
            disabled={actionLoading}
          >
            <Text style={styles.rejectBtnText}>Reject</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.acceptBtn]}
            onPress={handleAcceptJob}
            disabled={actionLoading}
          >
            {actionLoading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.acceptBtnText}>Accept Job</Text>}
          </TouchableOpacity>
        </View>
      )}

      {Number(booking.status) === 2 && (
        <View style={bottomBarStyle}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.progressBtn]}
            onPress={() => handleChangeStatus(5)}
            disabled={actionLoading}
          >
            {actionLoading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <Ionicons name="navigate-outline" size={18} color="#fff" style={{ marginRight: 6 }} />
                <Text style={styles.progressBtnText}>Tap when On My Way</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {Number(booking.status) === 5 && (
        <View style={bottomBarStyle}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.progressBtn]}
            onPress={() => handleChangeStatus(6)}
            disabled={actionLoading}
          >
            {actionLoading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <Ionicons name="location-outline" size={18} color="#fff" style={{ marginRight: 6 }} />
                <Text style={styles.progressBtnText}>Tap when Arrived</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {Number(booking.status) === 6 && (
        <View style={bottomBarStyle}>
          {isHoldAuthorized ? (
            <TouchableOpacity
              style={[styles.actionBtn, styles.progressBtn, { flexDirection: "row" }]}
              onPress={handleGoToAdjustPrice}
              disabled={actionLoading}
            >
              <Ionicons name="pricetag-outline" size={18} color="#fff" style={{ marginRight: 6 }} />
              <Text style={styles.progressBtnText}>Submit Final Price</Text>
            </TouchableOpacity>
          ) : isHoldExplicitlyPending ? (
            <TouchableOpacity
              style={[styles.actionBtn, styles.awaitingHoldBtn]}
              onPress={() => {
                fetchJobDetails(false);
                Alert.alert(
                  "Pre-Authorisation Pending",
                  "Waiting for the customer to approve the temporary card hold before proceeding."
                );
              }}
              disabled={actionLoading}
            >
              <Ionicons name="time-outline" size={18} color="#92400E" style={{ marginRight: 6 }} />
              <Text style={styles.awaitingHoldBtnText}>Awaiting Customer Pre-Authorisation...</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.actionBtn, styles.progressBtn, { flexDirection: "row" }]}
              onPress={() => {
                Alert.alert(
                  "Customer Pre-Authorisation",
                  "Has the customer completed card pre-authorisation?",
                  [
                    { text: "Check Status", style: "cancel", onPress: () => fetchJobDetails(false) },
                    { text: "Proceed to Quote", onPress: handleGoToAdjustPrice },
                  ]
                );
              }}
              disabled={actionLoading}
            >
              <Ionicons name="pricetag-outline" size={18} color="#fff" style={{ marginRight: 6 }} />
              <Text style={styles.progressBtnText}>Submit Final Price</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {Number(booking.status) === 3 && (
        <View style={bottomBarStyle}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.secondaryActionBtn, { flex: 1.15, paddingHorizontal: 6 }]}
            onPress={() => setAddQuoteModalVisible(true)}
            disabled={actionLoading || hasPendingAddQuote}
          >
            <Ionicons name="add-circle-outline" size={17} color="#1A6B6B" style={{ marginRight: 4 }} />
            <Text style={[styles.secondaryActionBtnText, { fontSize: 13.5 }]} numberOfLines={1}>Quote Extra Work</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.progressBtn, { flex: 1.05, paddingHorizontal: 6 }]}
            onPress={() => {
              if (hasPendingAddQuote) {
                Alert.alert(
                  "Completion Blocked",
                  "You have an additional quote awaiting the client's response. Please wait for their approval or withdraw the quote before marking the job as complete."
                );
                return;
              }
              handleGoToComplete();
            }}
            disabled={actionLoading}
          >
            <Text style={[styles.progressBtnText, { fontSize: 13.5 }]} numberOfLines={1}>Mark As Complete</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Reject Reason Modal */}
      <Modal
        visible={rejectModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Reject Job</Text>
            <Text style={styles.modalSubtitle}>Please provide a reason for rejecting this assignment.</Text>

            <TextInput
              style={styles.textInput}
              placeholder="e.g. Too far, not available..."
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setRejectModalVisible(false)}
                disabled={actionLoading}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSubmitBtn}
                onPress={handleRejectJob}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text style={styles.modalSubmitText}>Submit</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Submit Additional Quote Modal */}
      <Modal
        visible={addQuoteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAddQuoteModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Quote Additional Work</Text>
            <Text style={styles.modalSubtitle}>
              Quote the extra amount for additional work found during the job. The client will be asked to approve the extra amount.
            </Text>

            <Text style={styles.inputFieldLabel}>Extra Amount (€, min 0.50)</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. 35.00"
              keyboardType="numeric"
              value={additionalAmount}
              onChangeText={setAdditionalAmount}
            />

            <Text style={styles.inputFieldLabel}>Description of Extra Work</Text>
            <TextInput
              style={styles.textInput}
              placeholder="What additional work is needed and why..."
              value={additionalDescription}
              onChangeText={setAdditionalDescription}
              multiline
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => {
                  setAddQuoteModalVisible(false);
                  setAdditionalAmount("");
                  setAdditionalDescription("");
                }}
                disabled={actionLoading}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { backgroundColor: "#1A6B6B" }]}
                onPress={handleSubmitAdditionalQuote}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text style={styles.modalSubmitText}>Submit Quote</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Withdraw Additional Quote Modal */}
      <Modal
        visible={withdrawModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setWithdrawModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Withdraw Additional Quote</Text>
            <Text style={styles.modalSubtitle}>
              Withdraw this quote if the client has not answered so that you can proceed to complete the job at the agreed price.
            </Text>

            <Text style={styles.inputFieldLabel}>Reason for Withdrawal (Optional)</Text>
            <TextInput
              style={styles.textInput}
              placeholder="e.g. Client decided not to proceed with additional work..."
              value={withdrawReason}
              onChangeText={setWithdrawReason}
              multiline
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => {
                  setWithdrawModalVisible(false);
                  setWithdrawReason("");
                  setSelectedQuoteIdForWithdraw(null);
                }}
                disabled={actionLoading}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSubmitBtn}
                onPress={handleWithdrawAdditionalQuote}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text style={styles.modalSubmitText}>Withdraw</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Zoom Image Modal */}
      <Modal visible={zoomModalVisible} transparent={true} animationType="fade" onRequestClose={() => setZoomModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' }}>
          <TouchableOpacity style={{ position: 'absolute', top: Platform.OS === 'ios' ? 50 : 30, right: 20, zIndex: 10, padding: 10 }} onPress={() => setZoomModalVisible(false)}>
            <Ionicons name="close" size={32} color="#fff" />
          </TouchableOpacity>
          {selectedImage && (
            <Image source={{ uri: selectedImage }} style={{ width: '100%', height: '80%', resizeMode: 'contain' }} />
          )}
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f9fafb",
    paddingTop: Platform.OS === 'android' ? 40 : 0,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: "#f9fafb",
    alignItems: "center",
    justifyContent: "center",
  },
  errorText: {
    fontSize: 16,
    fontFamily: "Lato",
    color: "#4b5563",
    marginBottom: 16,
  },
  backBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: "#1A6B6B",
    borderRadius: 8,
  },
  backBtnText: {
    color: "#ffffff",
    fontFamily: "Lato-Bold",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: "DemoOsbert-Bold",
    color: "#1f2937",
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 110,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  bookingCode: {
    fontSize: 14,
    fontFamily: "Lato-Bold",
    color: "#1A6B6B",
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 12,
    fontFamily: "Lato-Bold",
  },
  serviceTitle: {
    fontSize: 22,
    fontFamily: "DemoOsbert-Bold",
    color: "#1f2937",
    marginBottom: 8,
  },
  priceText: {
    fontSize: 16,
    fontFamily: "Lato-Bold",
    color: "#1f2937",
    marginBottom: 16,
  },
  divider: {
    height: 1,
    backgroundColor: "#f3f4f6",
    marginVertical: 16,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#f0fdfa",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  infoTextContainer: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 12,
    fontFamily: "Lato",
    color: "#6b7280",
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 15,
    fontFamily: "Lato-Bold",
    color: "#1f2937",
    lineHeight: 22,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: "DemoOsbert-Bold",
    color: "#1f2937",
    marginBottom: 12,
  },
  photosGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  photoWrapper: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  galleryImage: {
    width: "100%",
    height: "100%",
    resizeMode: "cover",
  },
  bottomActions: {
    flexDirection: "row",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
    gap: 12,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rejectBtn: {
    backgroundColor: "#fee2e2",
  },
  rejectBtnText: {
    color: "#DC2626",
    fontFamily: "Lato-Bold",
    fontSize: 16,
  },
  acceptBtn: {
    backgroundColor: "#10b981",
  },
  acceptBtnText: {
    color: "#ffffff",
    fontFamily: "Lato-Bold",
    fontSize: 16,
  },
  progressBtn: {
    backgroundColor: "#1A6B6B",
  },
  progressBtnText: {
    color: "#ffffff",
    fontFamily: "Lato-Bold",
    fontSize: 16,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 24,
  },
  modalTitle: {
    fontSize: 20,
    fontFamily: 'DemoOsbert-Bold',
    color: '#1f2937',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 14,
    fontFamily: 'Lato',
    color: '#6b7280',
    marginBottom: 20,
  },
  textInput: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 8,
    padding: 12,
    fontFamily: 'Lato',
    fontSize: 14,
    minHeight: 100,
    textAlignVertical: 'top',
    marginBottom: 24,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  modalCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  modalCancelText: {
    color: '#6b7280',
    fontFamily: 'Lato-Bold',
  },
  modalSubmitBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: '#DC2626',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 80,
  },
  modalSubmitText: {
    color: '#ffffff',
    fontFamily: 'Lato-Bold',
  },
  secondaryActionBtn: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1.5,
    borderColor: '#1A6B6B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionBtnText: {
    color: '#1A6B6B',
    fontFamily: 'Lato-Bold',
    fontSize: 15,
  },
  quoteStatusBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 16,
    marginBottom: 20,
  },
  quoteStatusHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  quoteStatusTitle: {
    fontSize: 16,
    fontFamily: 'Lato-Bold',
    color: '#92400E',
  },
  quoteStatusText: {
    fontSize: 14,
    fontFamily: 'Lato',
    color: '#78350F',
    lineHeight: 20,
  },
  quoteDetailText: {
    fontSize: 14,
    fontFamily: 'Lato',
    color: '#92400E',
    marginBottom: 4,
  },
  withdrawBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#FEE2E2',
    borderRadius: 8,
  },
  withdrawBtnText: {
    fontSize: 13,
    fontFamily: 'Lato-Bold',
    color: '#DC2626',
  },
  noticeBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 16,
    marginBottom: 20,
  },
  noticeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  noticeTitle: {
    fontSize: 15,
    fontFamily: 'Lato-Bold',
    color: '#92400E',
  },
  noticeText: {
    fontSize: 14,
    fontFamily: 'Lato',
    color: '#78350F',
    lineHeight: 20,
  },
  inputFieldLabel: {
    fontSize: 13,
    fontFamily: 'Lato-Bold',
    color: '#374151',
    marginBottom: 6,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 8,
    padding: 12,
    fontFamily: 'Lato',
    fontSize: 15,
    backgroundColor: '#f9fafb',
    color: '#1f2937',
    marginBottom: 16,
  },
  declinedRecordBox: {
    backgroundColor: '#FFF8F8',
    borderWidth: 1.5,
    borderColor: '#FECACA',
    borderRadius: 14,
    padding: 16,
    marginBottom: 20,
  },
  declinedRecordHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  declinedTag: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 4,
  },
  declinedTagText: {
    fontSize: 11,
    fontFamily: 'Lato-Bold',
    color: '#B91C1C',
    letterSpacing: 0.5,
  },
  declinedRecordTitle: {
    fontSize: 16,
    fontFamily: 'Lato-Bold',
    color: '#991B1B',
  },
  declinedDetailText: {
    fontSize: 14,
    fontFamily: 'Lato',
    color: '#991B1B',
    marginBottom: 8,
  },
  declinedReasonBox: {
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  declinedReasonLabel: {
    fontSize: 12,
    fontFamily: 'Lato-Bold',
    color: '#991B1B',
    marginBottom: 2,
  },
  declinedReasonText: {
    fontSize: 13,
    fontFamily: 'Lato',
    color: '#4B5563',
    lineHeight: 18,
  },
  declinedNoticeFooter: {
    fontSize: 12,
    fontFamily: 'Lato',
    color: '#991B1B',
    lineHeight: 18,
    marginTop: 4,
  },
  checkHoldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 10,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  checkHoldBtnText: {
    fontSize: 13,
    fontFamily: 'Lato-Bold',
    color: '#92400E',
  },
  holdApprovedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 8,
  },
  holdApprovedPillText: {
    fontSize: 12.5,
    fontFamily: 'Lato-Bold',
    color: '#15803D',
  },
  awaitingHoldBtn: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  awaitingHoldBtnText: {
    color: '#92400E',
    fontFamily: 'Lato-Bold',
    fontSize: 14,
  },
});
