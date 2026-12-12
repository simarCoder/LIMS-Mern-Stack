import { useState, useEffect, useCallback, useRef } from "react";
import {
  Users,
  UserPlus,
  Pencil,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
} from "lucide-react";
import {
  fetchPatientsPaginated,
  fetchPatient,
  fetchTestCatalog,
  createPatient,
  updatePatient,
  deletePatient as deletePatientApi,
  registerPatientWithOrder,
  fetchPatientReceipt,
  fetchDiagnosisByPatient,
  updateOrderSpecimens,
  fetchDoctors,
} from "../services/api";
import { getReceiptConfig } from "../components/patients/receiptConfig";
import {
  BATCH_LIMIT,
  buildBatchKey,
  getCachedPageFromBatch,
  getCachedTestCatalog,
  getSavedViewState,
  getTodayRange,
  invalidateDomainCache,
  saveViewState,
  setCachedBatch,
  setCachedTestCatalog,
} from "../utils/limsCache";
import RegistrationForm from "../components/patients/RegistrationForm";
import PatientList from "../components/patients/PatientList";
import PrintReceipt from "../components/patients/PrintReceipt";
import SampleCollectionModal from "../components/specimens/SampleCollectionModal";
import { mapTestsToSpecimens } from "../components/specimens/tubeTypes";

export default function PatientsPage({
  patients = [],
  setPatients,
  route = { sub: "list", id: null },
  navigateTo,
}) {
  const activeTab = route.sub === "new" || route.sub === "edit" ? "new" : "list";
  const initialView = getSavedViewState("patients", {
    dateRange: getTodayRange(),
    search: "",
    page: 1,
  });

  const [tests, setTests] = useState(() => getCachedTestCatalog() || []);
  const [doctors, setDoctors] = useState([]);
  const [receipt, setReceipt] = useState(null);
  const [editingOrder, setEditingOrder] = useState(null);
  const [editingPatientRemote, setEditingPatientRemote] = useState(null);
  const [search, setSearch] = useState(initialView.search || "");
  const [dateRange, setDateRange] = useState(initialView.dateRange || getTodayRange());
  const [page, setPage] = useState(initialView.page || 1);
  const [totalCount, setTotalCount] = useState(0);
  const [bufferedCount, setBufferedCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", message: "" });
  const [specimenModalState, setSpecimenModalState] = useState({
    isOpen: false,
    patient: null,
    order: null,
    initialSpecimens: [],
  });
  const searchDebounceRef = useRef(null);

  // Derive editing patient from current list or direct API fallback
  const editingPatient =
    route.sub === "edit" && route.id
      ? patients.find((p) => p.id === route.id) || editingPatientRemote
      : null;

  // Persist view filter/page across tab switches & reloads
  useEffect(() => {
    saveViewState("patients", { dateRange, search, page });
  }, [dateRange, search, page]);

  // Unified paginated + cached patient loader (50/page, 100/backend batch)
  const loadPatients = useCallback(
    async ({
      searchQuery = search,
      range = dateRange,
      targetPage = page,
      forceRefresh = false,
    } = {}) => {
      const filterParts = {
        q: (searchQuery || "").trim(),
        type: range?.type || "today",
        from: range?.fromDate || "",
        to: range?.toDate || "",
      };

      if (!forceRefresh) {
        const cached = getCachedPageFromBatch("patients", filterParts, targetPage);
        if (cached) {
          setPatients(cached.items);
          setTotalCount(cached.total);
          setBufferedCount(cached.bufferedCount);
          setIsLoading(false);
          return;
        }
      } else {
        invalidateDomainCache("patients");
        invalidateDomainCache("collection");
        invalidateDomainCache("samples");
      }

      setIsLoading(true);
      try {
        const { backendPage } = buildBatchKey("patients", filterParts, targetPage);
        const res = await fetchPatientsPaginated({
          q: filterParts.q,
          dateRange: range,
          page: backendPage,
          limit: BATCH_LIMIT,
        });
        setCachedBatch("patients", filterParts, targetPage, res);
        const slice = getCachedPageFromBatch("patients", filterParts, targetPage);
        if (slice) {
          setPatients(slice.items);
          setTotalCount(slice.total);
          setBufferedCount(slice.bufferedCount);
        } else {
          setPatients(Array.isArray(res?.items) ? res.items : []);
          setTotalCount(Number(res?.total || 0));
          setBufferedCount(Array.isArray(res?.items) ? res.items.length : 0);
        }
      } catch (err) {
        setFeedback({
          type: "error",
          message: err.message || "Failed to load patient records from backend.",
        });
      } finally {
        setIsLoading(false);
      }
    },
    [setPatients, search, dateRange, page]
  );

  // Initial load on mount: uses cached page if available, only fetches test catalog & doctors cleanly
  useEffect(() => {
    void loadPatients({ searchQuery: search, range: dateRange, targetPage: page });

    let active = true;
    fetchDoctors(false)
      .then((docList) => {
        if (active && Array.isArray(docList)) {
          setDoctors(docList);
        }
      })
      .catch(() => {});

    const cachedTests = getCachedTestCatalog();
    if (cachedTests && cachedTests.length > 0) {
      setTests(cachedTests);
      return () => {
        active = false;
      };
    }

    fetchTestCatalog(false)
      .then((testData) => {
        if (active && Array.isArray(testData)) {
          setTests(testData);
          setCachedTestCatalog(testData);
        }
      })
      .catch((err) => {
        console.warn("Test catalog load deferred:", err.message);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Synchronize receipt fetching for direct URL linking (e.g. /patients/:id/receipt)
  useEffect(() => {
    if (route.sub !== "receipt" || !route.id) return;
    let active = true;

    fetchPatientReceipt(route.id)
      .then((res) => {
        if (active && res?.receipt) {
          setReceipt(res.receipt);
        }
      })
      .catch((err) => {
        if (active) {
          setFeedback({
            type: "error",
            message: err.message || "Could not retrieve patient receipt.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [route.sub, route.id]);

  // Fetch existing patient + order when entering edit mode directly
  useEffect(() => {
    if (route.sub !== "edit" || !route.id) {
      setEditingOrder(null);
      setEditingPatientRemote(null);
      return;
    }
    let active = true;
    if (!patients.some((p) => p.id === route.id)) {
      fetchPatient(route.id)
        .then((pData) => {
          if (active && pData) setEditingPatientRemote(pData);
        })
        .catch(() => {});
    }
    fetchPatientReceipt(route.id)
      .then((res) => {
        if (active && res?.receipt) {
          setEditingOrder(res.receipt);
        }
      })
      .catch((err) => {
        console.error("Could not fetch order for edit:", err);
      });

    return () => {
      active = false;
    };
  }, [route.sub, route.id, patients]);

  // Handle Search Input Change with Debounce -> resets to page 1
  function handleSearchChange(val) {
    setSearch(val);
    setPage(1);
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    searchDebounceRef.current = setTimeout(() => {
      void loadPatients({ searchQuery: val, range: dateRange, targetPage: 1 });
    }, 250);
  }

  function handleDateRangeChange(nextRange) {
    setDateRange(nextRange);
    setPage(1);
    void loadPatients({ searchQuery: search, range: nextRange, targetPage: 1 });
  }

  function handlePageChange(nextPage) {
    setPage(nextPage);
    void loadPatients({ searchQuery: search, range: dateRange, targetPage: nextPage });
  }

  // Handle New Registration or Update Submit
  async function handlePatientSubmit(payload) {
    setIsSaving(true);
    setFeedback({ type: "", message: "" });

    try {
      if (editingPatient) {
        // HTTP PUT Update
        const response = await updatePatient(editingPatient.id, payload);
        const updated = response.patient || response;
        invalidateDomainCache("patients");
        invalidateDomainCache("collection");
        invalidateDomainCache("samples");
        invalidateDomainCache("diagnosis");
        invalidateDomainCache("collection");
        invalidateDomainCache("samples");
        setPatients((prev) =>
          prev.map((p) => (p.id === updated.id ? updated : p))
        );
        if (response.order) {
          setReceipt(response.order);
          const items = response.order.items || [];
          const currentSpecimens =
            response.order.specimens && response.order.specimens.length > 0
              ? response.order.specimens
              : mapTestsToSpecimens(items);
          setSpecimenModalState({
            isOpen: true,
            patient: updated,
            order: response.order,
            initialSpecimens: currentSpecimens,
          });
        } else {
          navigateTo?.("/patients");
        }
        setFeedback({
          type: "success",
          message: `Patient ${updated.patient_name} updated successfully.`,
        });
      } else if (payload.head_test_ids && payload.head_test_ids.length > 0) {
        // HTTP POST Registration + Order Creation (Atomic)
        const response = await registerPatientWithOrder({
          patient: {
            honorific_title: payload.honorific_title,
            patient_name: payload.patient_name,
            patient_age: payload.patient_age,
            patient_age_type: payload.patient_age_type,
            patient_gender: payload.patient_gender,
            patient_phone: payload.patient_phone,
            patient_email: payload.patient_email,
            patient_address: payload.patient_address,
            patient_relation: payload.patient_relation,
            patient_relation_name: payload.patient_relation_name,
            machine_id: payload.machine_id,
            sample_collected: payload.sample_collected,
          },
          head_test_ids: payload.head_test_ids,
          discount: payload.discount,
          sample_collected: payload.sample_collected,
          payment_mode: payload.payment_mode,
          payment_status: payload.payment_status || "Paid",
          paid_amount: payload.paid_amount,
          test_rates: payload.test_rates,
          referring_doctor_id: payload.referring_doctor_id,
          referring_doctor_name: payload.referring_doctor_name,
        });

        const newPatient = response.patient;
        const newOrder = response.order;
        invalidateDomainCache("patients");
        invalidateDomainCache("collection");
        invalidateDomainCache("samples");
        invalidateDomainCache("diagnosis");
        invalidateDomainCache("collection");
        invalidateDomainCache("samples");
        setPatients((prev) => [
          newPatient,
          ...prev.filter((p) => p.id !== newPatient.id),
        ]);
        setTotalCount((prev) => prev + 1);
        setReceipt(newOrder);

        // Pre-compute tube specimens from prescribed tests
        const orderedItems =
          newOrder?.items ||
          tests.filter((t) => payload.head_test_ids?.includes(t.head_test_id));
        const initialTubes = mapTestsToSpecimens(orderedItems);

        // Open Sample Collection Edit Modal before proceeding to receipt
        setSpecimenModalState({
          isOpen: true,
          patient: newPatient,
          order: newOrder,
          initialSpecimens: initialTubes,
        });

        setFeedback({
          type: "success",
          message: `Patient ${newPatient.patient_name} (${newPatient.patientId}) registered! Verify sample collection tubes below.`,
        });
      } else {
        // HTTP POST Demographic-Only Registration
        const response = await createPatient(payload);
        const newPatient = response.patient || response;
        invalidateDomainCache("patients");
        invalidateDomainCache("collection");
        invalidateDomainCache("samples");
        setPatients((prev) => [newPatient, ...prev]);
        setTotalCount((prev) => prev + 1);
        const demoSlip = {
          patient: newPatient,
          order_no: newPatient.patientId,
          created_at: newPatient.patient_created_at || new Date().toISOString(),
          items: [],
          total: 0,
          subtotal: 0,
          discount: 0,
          sample_collected: payload.sample_collected,
        };
        setReceipt(demoSlip);

        const initialTubes = mapTestsToSpecimens([]);
        setSpecimenModalState({
          isOpen: true,
          patient: newPatient,
          order: demoSlip,
          initialSpecimens: initialTubes,
        });

        setFeedback({
          type: "success",
          message: `Patient ${newPatient.patient_name} (${newPatient.patientId}) registered. Confirm sample tubes below.`,
        });
      }
    } catch (err) {
      throw new Error(
        err.message || "Could not save patient. Please check inputs.",
        { cause: err }
      );
    } finally {
      setIsSaving(false);
    }
  }

  // Handle saving specimens from SampleCollectionModal
  async function handleSaveSpecimens(savedSpecimens) {
    const currentOrder = specimenModalState.order;
    const currentPatient = specimenModalState.patient;

    if (currentOrder && currentOrder.id && typeof currentOrder.id === "number") {
      try {
        const res = await updateOrderSpecimens(currentOrder.id, {
          specimens: savedSpecimens,
          sample_collected: true,
        });
        if (res?.order) {
          setReceipt(res.order);
        }
      } catch (err) {
        console.error("Failed to update specimen collection:", err);
      }
    }

    if (currentPatient) {
      setPatients((prev) =>
        prev.map((p) =>
          p.id === currentPatient.id ? { ...p, sample_collected: true } : p
        )
      );
    }

    setSpecimenModalState({
      isOpen: false,
      patient: null,
      order: null,
      initialSpecimens: [],
    });

    if (currentPatient?.id) {
      navigateTo?.(`/patients/${currentPatient.id}/receipt`);
    }
  }

  // Handle closing SampleCollectionModal
  function handleCloseSpecimenModal() {
    const currentPatient = specimenModalState.patient;
    setSpecimenModalState({
      isOpen: false,
      patient: null,
      order: null,
      initialSpecimens: [],
    });
    if (currentPatient?.id) {
      navigateTo?.(`/patients/${currentPatient.id}/receipt`);
    }
  }

  // Handle Soft-Delete
  async function handleDelete(patient) {
    try {
      await deletePatientApi(patient.id);
      invalidateDomainCache("patients");
      invalidateDomainCache("diagnosis");
      setPatients((prev) => prev.filter((p) => p.id !== patient.id));
      setTotalCount((prev) => Math.max(0, prev - 1));
      setFeedback({
        type: "success",
        message: `Patient ${patient.patient_name} archived.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || "Failed to remove patient record.",
      });
    }
  }

  // Trigger Edit Mode (Switches to form tab with populated patient)
  function startEdit(patient) {
    navigateTo?.(`/patients/${patient.id}/edit`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Cancel / Close Form
  function cancelForm() {
    navigateTo?.("/patients");
  }

  // View / Restore receipt for an existing patient
  async function handleViewReceipt(patient) {
    try {
      setIsLoading(true);
      navigateTo?.(`/patients/${patient.id}/receipt`);
      const res = await fetchPatientReceipt(patient.id);
      if (res && res.receipt) {
        setReceipt(res.receipt);
      } else {
        setReceipt({
          patient,
          order_no: patient.patientId || `P${patient.id}`,
          created_at: patient.patient_created_at,
          items: [],
          total: 0,
          subtotal: 0,
          discount: 0,
          sample_collected: Boolean(patient.sample_collected),
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || "Failed to load receipt for this patient.",
      });
    } finally {
      setIsLoading(false);
    }
  }

  // Directly navigate to the patient's diagnostic results workspace
  async function handleDiagnosis(patient) {
    if (!patient) return;
    try {
      setIsLoading(true);
      setFeedback({ type: "", message: "" });

      // 1. If patient record already has the latest_order_id attached:
      if (patient.latest_order_id) {
        navigateTo?.(`/diagnosis/${patient.latest_order_id}`);
        return;
      }

      // 2. Query patient's diagnostic order from backend
      try {
        const orderRes = await fetchDiagnosisByPatient(patient.id);
        if (orderRes && orderRes.id) {
          navigateTo?.(`/diagnosis/${orderRes.id}`);
          return;
        }
      } catch {
        // Fallback to fetchPatientReceipt if needed
        const receiptRes = await fetchPatientReceipt(patient.id);
        if (receiptRes?.has_order && receiptRes?.receipt?.id) {
          navigateTo?.(`/diagnosis/${receiptRes.receipt.id}`);
          return;
        }
      }

      // 3. If patient has no tests prescribed yet
      setFeedback({
        type: "error",
        message: `No laboratory tests prescribed for ${patient.patient_name || "this patient"} yet. Please prescribe tests in the edit form first to enter diagnosis.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || `Could not open diagnosis for ${patient.patient_name}.`,
      });
    } finally {
      setIsLoading(false);
    }
  }

  // If receipt is active, display Printable Receipt View
  if (receipt || (route.sub === "receipt" && route.id)) {
    return (
      <div className="space-y-4">
        <div className="print:hidden flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setReceipt(null);
              navigateTo?.("/patients");
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer shadow-2xs"
          >
            <ArrowLeft size={16} />
            <span>Back to Patient Directory</span>
          </button>
        </div>

        {receipt ? (
          <PrintReceipt
            receipt={receipt}
            onOpenSpecimenModal={() => {
              const currentPatient =
                receipt.patient || patients.find((p) => p.id === route.id);
              const items = receipt.items || [];
              const currentSpecimens =
                receipt.specimens && receipt.specimens.length > 0
                  ? receipt.specimens
                  : mapTestsToSpecimens(items);
              setSpecimenModalState({
                isOpen: true,
                patient: currentPatient,
                order: receipt,
                initialSpecimens: currentSpecimens,
              });
            }}
            onReset={() => {
              setReceipt(null);
              navigateTo?.("/patients/new");
            }}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
            Loading receipt...
          </div>
        )}

        {/* Sample Collection Modal also accessible when viewing receipt */}
        <SampleCollectionModal
          isOpen={specimenModalState.isOpen}
          initialSpecimens={specimenModalState.initialSpecimens}
          patient={specimenModalState.patient}
          order={specimenModalState.order}
          onSave={handleSaveSpecimens}
          onClose={handleCloseSpecimenModal}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1600px] space-y-4">
      {/* Top Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Patients
          </h1>
        </div>
      </div>

      {/* Sub Navigation Bar System: Directory vs New Registration Tabs */}
      <div className="border-b border-slate-200 bg-white rounded-t-xl px-2 flex items-center gap-2 shadow-2xs">
        <button
          type="button"
          onClick={() => {
            navigateTo?.("/patients");
          }}
          className={`flex items-center gap-2.5 border-b-2 px-5 py-3.5 text-sm sm:text-base font-bold transition cursor-pointer ${
            activeTab === "list"
              ? "border-teal-600 text-teal-700 bg-teal-50/40"
              : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
          }`}
        >
          <Users size={18} />
          <span>Patient Directory</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 font-mono font-bold">
            {totalCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            navigateTo?.("/patients/new");
          }}
          className={`flex items-center gap-2.5 border-b-2 px-5 py-3.5 text-sm sm:text-base font-bold transition cursor-pointer ${
            activeTab === "new"
              ? "border-teal-600 text-teal-700 bg-teal-50/40"
              : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
          }`}
        >
          {editingPatient ? <Pencil size={18} /> : <UserPlus size={18} />}
          <span>
            {editingPatient
              ? `Edit: ${editingPatient.patient_name} (${editingPatient.patientId})`
              : "New Registration"}
          </span>
        </button>
      </div>

      {/* Global Feedback Banner */}
      {feedback.message && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm font-medium ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === "error" ? (
              <AlertCircle size={18} className="shrink-0 text-rose-600" />
            ) : (
              <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ type: "", message: "" })}
            className="text-xs font-bold opacity-60 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Content depending on Active Sub Tab */}
      {activeTab === "new" ? (
        <RegistrationForm
          key={editingPatient?.id || "new"}
          initialData={editingPatient}
          initialOrder={editingOrder}
          tests={tests}
          doctors={doctors}
          onSubmit={handlePatientSubmit}
          onCancel={cancelForm}
          isSaving={isSaving}
        />
      ) : (
        <PatientList
          patients={patients}
          totalCount={totalCount}
          page={page}
          bufferedCount={bufferedCount}
          onPageChange={handlePageChange}
          dateRange={dateRange}
          onDateRangeChange={handleDateRangeChange}
          search={search}
          onSearchChange={handleSearchChange}
          onRefresh={() =>
            void loadPatients({
              searchQuery: search,
              range: dateRange,
              targetPage: page,
              forceRefresh: true,
            })
          }
          isLoading={isLoading}
          onEdit={startEdit}
          onDelete={handleDelete}
          onViewReceipt={handleViewReceipt}
          onDiagnosis={handleDiagnosis}
          onAddNew={() => {
            navigateTo?.("/patients/new");
          }}
        />
      )}

      {/* Sample Collection Edit Modal (Vacutainer Tubes) */}
      <SampleCollectionModal
        isOpen={specimenModalState.isOpen}
        initialSpecimens={specimenModalState.initialSpecimens}
        patient={specimenModalState.patient}
        order={specimenModalState.order}
        onSave={handleSaveSpecimens}
        onClose={handleCloseSpecimenModal}
      />
    </div>
  );
}
