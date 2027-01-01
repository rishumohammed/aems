<template>
  <div class="payments-tab">
    <!-- KPIs -->
    <v-row dense class="mb-6">
      <v-col v-for="kpi in kpis" :key="kpi.label" cols="6" md="3">
        <KpiCard
          :title="kpi.label"
          :value="kpi.value"
          :icon="kpi.icon || 'mdi-currency-inr'"
          :color="kpi.color"
        />
      </v-col>
    </v-row>

    <!-- Action Header -->
    <div v-if="studentId" class="d-flex justify-end mb-4">
      <v-btn
        color="primary"
        prepend-icon="mdi-plus"
        rounded="lg"
        class="text-none font-weight-bold"
        @click="openCreateInvoiceModal"
      >
        Add Invoice / Payment
      </v-btn>
    </div>

    <!-- Invoices Table -->
    <v-data-table
      :headers="headers"
      :items="invoices"
      :loading="loading"
      :mobile="smAndDown"
      class="elevation-0 rounded-xl border"
    >
      <template v-slot:item.amount="{ item }">
        <span class="font-weight-bold">INR {{ Number(item.amount || 0).toLocaleString() }}</span>
      </template>

      <template v-slot:item.amount_paid="{ item }">
        <span class="font-weight-bold text-success">INR {{ Number(item.amount_paid || 0).toLocaleString() }}</span>
      </template>

      <template v-slot:item.balance_due="{ item }">
        <span :class="Number(item.balance_due || 0) > 0 ? 'font-weight-bold text-error' : 'text-grey'">
          INR {{ Number(item.balance_due || 0).toLocaleString() }}
        </span>
      </template>

      <template v-slot:item.payment_status="{ item }">
        <v-chip
          :color="getStatusColor(item.payment_status)"
          size="x-small"
          class="text-uppercase font-weight-bold"
        >
          {{ item.payment_status }}
        </v-chip>
      </template>

      <template v-slot:item.payment_references="{ item }">
        <span v-if="item.payment_references || item.payment_reference" class="text-caption font-weight-medium">
          {{ item.payment_references || item.payment_reference }}
        </span>
        <span v-else class="text-caption text-grey">&mdash;</span>
      </template>

      <template v-slot:item.actions="{ item }">
        <div class="d-flex align-center gap-1">
          <!-- Record Payment Button -->
          <v-btn 
            v-if="item.balance_due > 0" 
            color="success" 
            size="small" 
            variant="flat" 
            class="text-capitalize px-3"
            @click="openPaymentModal(item)"
          >
            Record Payment
          </v-btn>

          <!-- View Payment History & References -->
          <v-btn
            icon="mdi-history"
            size="small"
            variant="text"
            color="primary"
            title="View Payment History & Reference Numbers"
            @click="openHistoryModal(item)"
          ></v-btn>

          <!-- Adjust Price Button -->
          <v-btn
            icon="mdi-pencil-outline"
            size="small"
            variant="text"
            color="amber-darken-3"
            title="Adjust Total Course Price"
            @click="openAdjustPriceModal(item)"
          ></v-btn>

          <!-- PDF Invoice Download -->
          <v-btn
            icon="mdi-file-pdf-box"
            size="small"
            variant="text"
            color="error"
            title="Download Invoice PDF"
            :loading="generatingPdfId === item.id"
            @click="downloadPdf(item)"
          ></v-btn>
        </div>
      </template>
    </v-data-table>

    <!-- Record Payment Modal -->
    <v-dialog v-model="paymentModal" max-width="450px">
      <v-card class="rounded-xl overflow-hidden">
        <v-toolbar color="success" flat>
          <v-toolbar-title class="text-h6 font-weight-bold text-white">Record Payment</v-toolbar-title>
          <v-spacer></v-spacer>
          <v-btn icon="mdi-close" color="white" variant="text" @click="paymentModal = false"></v-btn>
        </v-toolbar>
        <v-card-text class="pa-6">
          <div class="mb-4 text-center">
            <div class="text-caption text-grey">Balance Due for Invoice #{{ selectedInvoice?.invoice_number || selectedInvoice?.id?.slice(0,8) }}</div>
            <div class="text-h5 font-weight-black text-error">INR {{ Number(selectedInvoice?.balance_due || 0).toLocaleString() }}</div>
          </div>
          <v-text-field v-model="paymentForm.amount" label="Amount Paid" type="number" variant="outlined" prefix="INR"></v-text-field>
          <v-select v-model="paymentForm.mode" :items="['cash', 'bank_transfer', 'cheque']" label="Payment Mode" variant="outlined"></v-select>
          <v-text-field v-model="paymentForm.reference" label="Reference Number" variant="outlined" placeholder="Transaction ID / Cheque No"></v-text-field>
          <v-text-field v-model="paymentForm.date" label="Payment Date" type="date" variant="outlined" persistent-placeholder></v-text-field>
        </v-card-text>
        <v-card-actions class="pa-6">
          <v-spacer></v-spacer>
          <v-btn @click="paymentModal = false" variant="text">Cancel</v-btn>
          <v-btn color="success" @click="submitPayment" :loading="submitting" elevation="0" class="px-8 px-6 font-weight-bold" variant="flat" rounded="lg">Confirm Payment</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Adjust Price Modal -->
    <v-dialog v-model="priceModal" max-width="480px">
      <v-card class="rounded-xl overflow-hidden">
        <v-toolbar color="amber-darken-3" flat>
          <v-toolbar-title class="text-h6 font-weight-bold text-white">Adjust Invoiced Course Price</v-toolbar-title>
          <v-spacer></v-spacer>
          <v-btn icon="mdi-close" color="white" variant="text" @click="priceModal = false"></v-btn>
        </v-toolbar>
        <v-card-text class="pa-6">
          <div class="mb-4">
            <div class="text-subtitle-1 font-weight-black">{{ selectedInvoice?.course_title || 'Course Fee' }}</div>
            <div class="text-caption text-grey">Invoice #{{ selectedInvoice?.invoice_number || selectedInvoice?.id?.slice(0,8) }}</div>
          </div>
          <v-text-field
            v-model="priceForm.price"
            label="Total Course Fee (INR)"
            variant="outlined"
            type="number"
            min="0"
            prefix="INR"
            class="mb-4"
          ></v-text-field>
          
          <v-card variant="tonal" color="amber-darken-4" class="rounded-lg pa-4 mb-2" flat>
            <div class="d-flex justify-space-between text-body-2 mb-1">
              <span>Adjusted Price:</span>
              <span class="font-weight-bold">INR {{ Number(priceForm.price || 0).toLocaleString() }}</span>
            </div>
            <div class="d-flex justify-space-between text-body-2 mb-1">
              <span>Amount Paid:</span>
              <span class="font-weight-bold text-success">INR {{ Number(selectedInvoice?.amount_paid || 0).toLocaleString() }}</span>
            </div>
            <v-divider class="my-2"></v-divider>
            <div class="d-flex justify-space-between text-subtitle-2 font-weight-black">
              <span>New Balance Due:</span>
              <span :class="calculatedAdjustedBalance > 0 ? 'text-error' : 'text-success'">
                INR {{ calculatedAdjustedBalance.toLocaleString() }}
              </span>
            </div>
          </v-card>
        </v-card-text>
        <v-card-actions class="pa-6">
          <v-spacer></v-spacer>
          <v-btn @click="priceModal = false" variant="text">Cancel</v-btn>
          <v-btn color="amber-darken-3" @click="submitAdjustPrice" :loading="adjustingPrice" elevation="0" class="px-6 font-weight-bold text-white" variant="flat" rounded="lg">Update Price</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Payment History & Reference Modal -->
    <v-dialog v-model="historyModal" max-width="620px">
      <v-card class="rounded-xl overflow-hidden">
        <v-toolbar color="primary" flat>
          <v-toolbar-title class="text-h6 font-weight-bold text-white">Payment History</v-toolbar-title>
          <v-spacer></v-spacer>
          <v-btn icon="mdi-close" color="white" variant="text" @click="historyModal = false"></v-btn>
        </v-toolbar>
        <v-card-text class="pa-6">
          <div class="mb-4">
            <div class="text-subtitle-1 font-weight-bold">{{ selectedInvoice?.course_title || 'Course Fee' }}</div>
            <div class="text-caption text-grey">Invoice #{{ selectedInvoice?.invoice_number || selectedInvoice?.id?.slice(0,8) }}</div>
          </div>

          <div v-if="loadingHistory" class="pa-8 text-center">
            <v-progress-circular indeterminate color="primary" size="32"></v-progress-circular>
          </div>
          <div v-else-if="paymentHistory.length === 0" class="pa-6 text-center text-grey border rounded-xl">
            No payment transactions recorded for this invoice.
          </div>
          <div v-else class="overflow-x-auto">
            <v-table density="comfortable" class="border rounded-xl">
            <thead>
              <tr>
                <th class="text-left text-caption font-weight-bold text-uppercase">Date</th>
                <th class="text-right text-caption font-weight-bold text-uppercase">Amount</th>
                <th class="text-left text-caption font-weight-bold text-uppercase">Mode</th>
                <th class="text-left text-caption font-weight-bold text-uppercase">Reference</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in paymentHistory" :key="p.id">
                <td class="text-caption">{{ formatPaymentDate(p.paid_at) }}</td>
                <td class="text-right font-weight-bold text-success text-caption">INR {{ Number(p.amount || 0).toLocaleString() }}</td>
                <td class="text-capitalize text-caption">{{ (p.mode || '').replace('_', ' ') }}</td>
                <td class="text-caption font-weight-medium">{{ p.reference || 'N/A' }}</td>
              </tr>
            </tbody>
          </v-table>
          </div>
        </v-card-text>
        <v-card-actions class="pa-4 pt-0">
          <v-spacer></v-spacer>
          <v-btn variant="text" @click="historyModal = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Create Invoice / Payment Modal -->
    <v-dialog v-model="createInvoiceModal" max-width="480px">
      <v-card class="rounded-xl overflow-hidden">
        <v-toolbar color="primary" flat>
          <v-toolbar-title class="text-h6 font-weight-bold text-white">Add Invoice / Payment</v-toolbar-title>
          <v-spacer></v-spacer>
          <v-btn icon="mdi-close" color="white" variant="text" @click="createInvoiceModal = false"></v-btn>
        </v-toolbar>
        <v-card-text class="pa-6">
          <v-select
            v-model="createInvoiceForm.course_id"
            :items="courseOptions"
            item-title="title"
            item-value="id"
            label="Enrolled Course *"
            variant="outlined"
            class="mb-3"
          ></v-select>
          <v-text-field
            v-model="createInvoiceForm.total_fee"
            label="Total Course Fee (can be 0 initially)"
            type="number"
            min="0"
            variant="outlined"
            prefix="INR"
            class="mb-3"
          ></v-text-field>
          <v-text-field
            v-model="createInvoiceForm.amount_paid"
            label="Amount Received Now (optional)"
            type="number"
            min="0"
            variant="outlined"
            prefix="INR"
            class="mb-3"
          ></v-text-field>
          <template v-if="Number(createInvoiceForm.amount_paid) > 0">
            <v-select
              v-model="createInvoiceForm.payment_mode"
              :items="['bank_transfer', 'cash', 'card', 'cheque']"
              label="Payment Mode"
              variant="outlined"
              class="mb-3"
            ></v-select>
            <v-text-field
              v-model="createInvoiceForm.reference"
              label="Reference Number"
              variant="outlined"
              placeholder="Transaction ID / Cheque No"
              class="mb-3"
            ></v-text-field>
            <v-text-field
              v-model="createInvoiceForm.payment_date"
              label="Payment Date"
              type="date"
              variant="outlined"
              persistent-placeholder
            ></v-text-field>
          </template>
        </v-card-text>
        <v-card-actions class="pa-6 pt-0">
          <v-spacer></v-spacer>
          <v-btn variant="text" @click="createInvoiceModal = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" :loading="creatingInvoice" @click="submitCreateInvoice">
            Save Invoice
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useDisplay } from 'vuetify';

const { smAndDown } = useDisplay();

const props = defineProps({
  invoices: { type: Array, required: true },
  loading: { type: Boolean, default: false },
  studentId: { type: String, default: '' },
  courses: { type: Array, default: () => [] }
});

const emit = defineEmits(['refresh']);

const { $api } = useNuxtApp();
const config = useRuntimeConfig();
const paymentModal = ref(false);
const submitting = ref(false);
const selectedInvoice = ref(null);

const priceModal = ref(false);
const adjustingPrice = ref(false);
const priceForm = ref({ price: 0 });

const historyModal = ref(false);
const loadingHistory = ref(false);
const paymentHistory = ref([]);

const createInvoiceModal = ref(false);
const creatingInvoice = ref(false);
const createInvoiceForm = ref({
  course_id: '',
  total_fee: 0,
  amount_paid: 0,
  payment_mode: 'bank_transfer',
  reference: '',
  payment_date: new Date().toISOString().split('T')[0]
});

const courseOptions = computed(() =>
  (props.courses || []).map((c) => ({
    id: c.course_id || c.id,
    title: c.title || c.course_title || 'Course'
  }))
);

const openCreateInvoiceModal = () => {
  createInvoiceForm.value = {
    course_id: courseOptions.value[0]?.id || '',
    total_fee: 0,
    amount_paid: 0,
    payment_mode: 'bank_transfer',
    reference: '',
    payment_date: new Date().toISOString().split('T')[0]
  };
  createInvoiceModal.value = true;
};

const submitCreateInvoice = async () => {
  if (!props.studentId || !createInvoiceForm.value.course_id) {
    alert('Please select an enrolled course');
    return;
  }
  creatingInvoice.value = true;
  try {
    await $api.post(`/admin/students/${props.studentId}/invoices`, {
      course_id: createInvoiceForm.value.course_id,
      total_fee: parseFloat(createInvoiceForm.value.total_fee) || 0,
      amount_paid: parseFloat(createInvoiceForm.value.amount_paid) || 0,
      payment_mode: createInvoiceForm.value.payment_mode,
      reference: createInvoiceForm.value.reference,
      payment_date: createInvoiceForm.value.payment_date
    });
    createInvoiceModal.value = false;
    emit('refresh');
  } catch (error) {
    console.error('Failed to create invoice:', error);
    alert(error.response?.data?.message || 'Failed to create invoice');
  } finally {
    creatingInvoice.value = false;
  }
};

const calculatedAdjustedBalance = computed(() => {
  const newP = parseFloat(priceForm.value.price) || 0;
  const paid = parseFloat(selectedInvoice.value?.amount_paid) || 0;
  return Math.max(0, newP - paid);
});

const openAdjustPriceModal = (invoice) => {
  selectedInvoice.value = invoice;
  priceForm.value.price = parseFloat(invoice.amount || 0);
  priceModal.value = true;
};

const submitAdjustPrice = async () => {
  if (!selectedInvoice.value?.id) return;
  adjustingPrice.value = true;
  try {
    await $api.put(`/admin/students/invoices/${selectedInvoice.value.id}/adjust-price`, {
      price: parseFloat(priceForm.value.price) || 0
    });
    priceModal.value = false;
    emit('refresh');
  } catch (error) {
    console.error('Failed to adjust price:', error);
    alert(error.response?.data?.message || 'Failed to adjust price');
  } finally {
    adjustingPrice.value = false;
  }
};

const paymentForm = ref({
  amount: 0,
  mode: 'bank_transfer',
  reference: '',
  date: new Date().toISOString().split('T')[0]
});

const headers = [
  { title: 'Invoice #', key: 'id', align: 'start', minWidth: '130px', value: v => v.invoice_number || v.id.slice(0,8).toUpperCase() },
  { title: 'Course', key: 'course_title', minWidth: '240px' },
  { title: 'Amount', key: 'amount', align: 'end', minWidth: '120px' },
  { title: 'Paid', key: 'amount_paid', align: 'end', minWidth: '120px' },
  { title: 'Balance', key: 'balance_due', align: 'end', minWidth: '120px' },
  { title: 'Status', key: 'payment_status', align: 'center', minWidth: '110px' },
  { title: 'Reference', key: 'payment_references', align: 'start', minWidth: '150px' },
  { title: 'Actions', key: 'actions', align: 'end', minWidth: '210px', sortable: false }
];

const kpis = computed(() => {
  const total = props.invoices.reduce((acc, i) => acc + parseFloat(i.amount || 0), 0);
  const paid = props.invoices.reduce((acc, i) => acc + parseFloat(i.amount_paid || 0), 0);
  const due = props.invoices.reduce((acc, i) => acc + parseFloat(i.balance_due || 0), 0);
  
  return [
    { label: 'Total Billed', value: 'INR ' + total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
    { label: 'Total Paid', value: 'INR ' + paid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), color: 'success' },
    { label: 'Balance Due', value: 'INR ' + due.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), color: 'error' },
    { label: 'Payment Status', value: due > 0 ? 'Partial' : (total > 0 ? 'Paid' : 'N/A'), icon: 'mdi-alert-circle-outline' }
  ];
});

const getStatusColor = (status) => {
  switch (status) {
    case 'paid': return 'success';
    case 'partial': return 'warning';
    case 'pending': return 'error';
    default: return 'grey';
  }
};

const getPdfUrl = (path) => {
  if (!path) return '';
  const base = config.public.apiBase.replace('/api', '');
  return path.startsWith('http') ? path : base + path;
};

const generatingPdfId = ref(null);

const downloadPdf = async (invoice) => {
  if (invoice.pdf_path) {
    window.open(getPdfUrl(invoice.pdf_path), '_blank');
    return;
  }
  generatingPdfId.value = invoice.id;
  try {
    const res = await $api.post(`/admin/finance/invoices/${invoice.id}/generate-pdf`);
    const pdfPath = res.data?.pdf_path || res.pdf_path;
    if (pdfPath) {
      invoice.pdf_path = pdfPath;
      window.open(getPdfUrl(pdfPath), '_blank');
    }
  } catch (err) {
    console.error('Failed to generate invoice PDF:', err);
    alert('Failed to generate invoice PDF');
  } finally {
    generatingPdfId.value = null;
  }
};

const openPaymentModal = (invoice) => {
  selectedInvoice.value = invoice;
  paymentForm.value.amount = invoice.balance_due;
  paymentForm.value.reference = '';
  paymentForm.value.date = new Date().toISOString().split('T')[0];
  paymentModal.value = true;
};

const formatPaymentDate = (dateStr) => {
  if (!dateStr) return 'N/A';
  return new Date(dateStr).toLocaleDateString();
};

const openHistoryModal = async (invoice) => {
  selectedInvoice.value = invoice;
  paymentHistory.value = [];
  historyModal.value = true;
  loadingHistory.value = true;
  try {
    const { data } = await $api.get(`/admin/students/invoices/${invoice.id}/payments`);
    paymentHistory.value = Array.isArray(data) ? data : [];
  } catch (error) {
    console.error('Failed to fetch payment history:', error);
  } finally {
    loadingHistory.value = false;
  }
};

const submitPayment = async () => {
  submitting.value = true;
  try {
    await $api.post(`/admin/students/invoices/${selectedInvoice.value.id}/record-payment`, paymentForm.value);
    paymentModal.value = false;
    emit('refresh');
  } catch (error) {
    console.error('Failed to record payment:', error);
  } finally {
    submitting.value = false;
  }
};
</script>

<style scoped>
.payments-tab :deep(th) {
  font-weight: 700 !important;
  color: #475569 !important;
}
.payments-tab :deep(td) {
  vertical-align: middle !important;
}
@media (min-width: 960px) {
  .payments-tab :deep(th),
  .payments-tab :deep(td) {
    white-space: nowrap !important;
  }
}
</style>
