<template>
  <v-container fluid class="pa-3 pa-sm-6">
    <div class="d-flex flex-column flex-sm-row align-start align-sm-center justify-space-between gap-4 mb-6 mb-md-8">
      <div>
        <h1 class="text-h5 text-sm-h4 font-weight-bold mb-1">Students</h1>
        <p class="text-body-2 text-sm-body-1 text-grey-darken-1 mb-0">Manage student lifecycles, progress, and billing.</p>
      </div>
      <div class="d-flex gap-2 flex-wrap w-100 w-sm-auto">
        <v-btn variant="outlined" rounded="lg" prepend-icon="mdi-file-export-outline" :loading="exporting" @click="exportCSV" class="flex-grow-1 flex-sm-grow-0">
          Export CSV
        </v-btn>
        <template v-if="authStore.userRole !== 'finance_staff'">
          <v-btn variant="outlined" rounded="lg" prepend-icon="mdi-file-import-outline" class="flex-grow-1 flex-sm-grow-0">Import CSV</v-btn>
          <v-btn color="primary" rounded="lg" prepend-icon="mdi-plus" @click="enrollModal = true" class="flex-grow-1 flex-sm-grow-0">Enroll Student</v-btn>
        </template>
      </div>
    </div>

    <!-- KPI Cards for Super Admin -->
    <v-row dense class="mb-6" v-if="authStore.userRole === 'super_admin'">
      <v-col cols="6" md="3">
        <KpiCard title="Total Students" :value="totalStudents" icon="mdi-account-group" color="blue" />
      </v-col>
      <v-col cols="6" md="3">
        <KpiCard title="Active Learners" :value="students.filter(s => s.status === 'active').length" icon="mdi-book-open-variant" color="green" subtitle="On this page" />
      </v-col>
      <v-col cols="6" md="3">
        <KpiCard title="Avg Progress" :value="Math.round(students.reduce((acc, s) => acc + (Number(s.avg_progress) || 0), 0) / (students.length || 1)) + '%'" icon="mdi-chart-line" color="purple" subtitle="On this page" />
      </v-col>
      <v-col cols="6" md="3">
        <KpiCard title="Pending Dues" :value="'₹' + students.reduce((acc, s) => acc + (Number(s.remaining_amount) || 0), 0).toLocaleString()" icon="mdi-cash-clock" color="orange" subtitle="On this page" />
      </v-col>
    </v-row>

    <!-- Filters -->
    <v-card class="rounded-xl mb-6 pa-4" variant="outlined">
      <v-row dense align="center">
        <v-col cols="12" md="4">
          <v-text-field
            v-model="filters.search"
            prepend-inner-icon="mdi-magnify"
            label="Search by name, email or phone..."
            variant="outlined"
            hide-details
            density="comfortable"
            @update:model-value="debouncedFetch"
          ></v-text-field>
        </v-col>
        <v-col cols="12" sm="6" md="2">
          <v-select
            v-model="filters.status"
            :items="['active', 'inactive', 'suspended']"
            label="Status"
            variant="outlined"
            hide-details
            density="comfortable"
            clearable
            @update:model-value="onFilterChange"
          ></v-select>
        </v-col>
        <v-col cols="12" sm="6" md="2">
          <v-select
            v-model="filters.paymentStatus"
            :items="['paid', 'partial', 'pending']"
            label="Payment"
            variant="outlined"
            hide-details
            density="comfortable"
            clearable
            @update:model-value="onFilterChange"
          ></v-select>
        </v-col>
        <v-col cols="12" sm="6" md="2">
          <v-select
            v-model="filters.studyMode"
            :items="[
              { title: 'Online', value: 'online' },
              { title: 'Offline', value: 'offline' }
            ]"
            label="Mode"
            variant="outlined"
            hide-details
            density="comfortable"
            clearable
            @update:model-value="onFilterChange"
          ></v-select>
        </v-col>
        <v-col cols="12" sm="6" md="1">
          <v-text-field
            v-model="filters.startDate"
            type="date"
            label="From"
            variant="outlined"
            hide-details
            density="comfortable"
            clearable
            @update:model-value="onFilterChange"
          ></v-text-field>
        </v-col>
        <v-col cols="12" sm="6" md="1">
          <v-text-field
            v-model="filters.endDate"
            type="date"
            label="To"
            variant="outlined"
            hide-details
            density="comfortable"
            clearable
            @update:model-value="onFilterChange"
          ></v-text-field>
        </v-col>
      </v-row>
    </v-card>

    <!-- Students Table -->
    <v-card class="rounded-xl overflow-hidden border" elevation="0">
      <v-data-table-server
        v-model:items-per-page="itemsPerPage"
        :headers="headers"
        :items="students"
        :items-length="totalStudents"
        :loading="loading"
        :mobile="smAndDown"
        @update:options="onOptionsUpdate"
        hover
        class="student-table"
      >
        <template v-slot:item.name="{ item }">
          <div class="d-flex align-center py-2 py-sm-3" style="min-width: 0;">
            <v-avatar :color="getAvatarColor(item.name)" size="40" class="mr-3 text-white font-weight-bold flex-shrink-0">
              {{ getInitials(item.name) }}
            </v-avatar>
            <div style="min-width: 0;">
              <div class="d-flex align-center flex-wrap gap-1">
                <span class="text-subtitle-2 font-weight-bold text-break">{{ item.name }}</span>
                <v-chip
                  :color="item.study_mode === 'offline' ? 'deep-orange' : 'primary'"
                  size="x-small"
                  variant="tonal"
                  class="text-uppercase font-weight-bold"
                >
                  {{ item.study_mode === 'offline' ? 'Offline' : 'Online' }}
                </v-chip>
              </div>
              <div class="text-caption text-grey mb-1 text-break">{{ item.email }}</div>
              
              <div class="mt-1 d-flex flex-wrap align-center gap-2" v-if="item.total_amount > 0">
                <v-chip :color="getPaymentColor(item.payment_status)" size="x-small" class="text-uppercase font-weight-bold" variant="flat">
                  {{ formatPaymentStatus(item.payment_status) }}
                </v-chip>
                <div class="text-caption text-grey-darken-1 d-flex align-center gap-1">
                  <span>Paid: ₹{{ item.amount_paid || 0 }} / ₹{{ item.total_amount || 0 }}</span>
                  <span v-if="item.remaining_amount > 0" class="text-error font-weight-medium">
                    &bull; Remaining: ₹{{ item.remaining_amount }}
                  </span>
                </div>
              </div>
              <div v-else class="mt-1">
                <span class="text-caption text-grey italic">Payment information unavailable</span>
              </div>
            </div>
          </div>
        </template>

        <template v-slot:item.institution="{ item }">
          <span v-if="item.college_name || item.last_company" class="text-body-2 text-grey-darken-2 text-break">
            {{ item.college_name || item.last_company }}
          </span>
          <span v-else class="text-caption text-grey">&mdash;</span>
        </template>

        <template v-slot:item.courses="{ item }">
          <div class="d-flex flex-wrap gap-1 py-2">
            <v-chip v-for="course in item.enrolled_courses" :key="course" size="x-small" color="primary" variant="tonal" class="font-weight-bold">
              {{ course }}
            </v-chip>
            <span v-if="!item.enrolled_courses || item.enrolled_courses.length === 0" class="text-caption text-grey italic">No courses</span>
          </div>
        </template>

        <template v-slot:item.progress="{ item }">
          <div style="min-width: 100px">
            <UiProgressFraction
              :current="Math.round(item.avg_progress || 0)"
              :total="100"
            />
          </div>
        </template>

        <template v-slot:item.status="{ item }">
          <v-chip :color="getStatusColor(item.status)" size="x-small" class="text-uppercase font-weight-bold">
            {{ item.status }}
          </v-chip>
        </template>

        <template v-slot:item.actions="{ item }">
          <v-btn
            color="primary"
            variant="tonal"
            size="small"
            class="text-capitalize font-weight-bold px-4"
            rounded="lg"
            :to="`/dashboard/students/${item.id}`"
          >
            View Details
          </v-btn>
        </template>
      </v-data-table-server>
    </v-card>

    <ManualEnrollModal v-model="enrollModal" @success="fetchStudents" />

    <!-- Add Student Modal -->
    <v-dialog v-model="showAddModal" max-width="500px" persistent>
      <v-card class="rounded-xl">
        <v-toolbar color="primary" flat>
          <v-toolbar-title class="text-h6 font-weight-bold text-white">
            Add New Student
          </v-toolbar-title>
          <v-spacer></v-spacer>
          <v-btn icon="mdi-close" color="white" variant="text" @click="showAddModal = false"></v-btn>
        </v-toolbar>

        <v-card-text class="pa-6">
          <v-form @submit.prevent="submitAddStudent">
            <v-text-field
              v-model="newStudent.name"
              label="Full Name"
              placeholder="John Doe"
              variant="outlined"
              class="mb-4"
              required
            ></v-text-field>
            <v-text-field
              v-model="newStudent.email"
              label="Email Address"
              type="email"
              placeholder="john@example.com"
              variant="outlined"
              class="mb-4"
              required
            ></v-text-field>
            <v-autocomplete
              v-model="newStudent.course_ids"
              :items="courses"
              item-title="title"
              item-value="id"
              label="Enroll in Courses (Optional)"
              variant="outlined"
              class="mb-4"
              multiple
              chips
              closable-chips
            ></v-autocomplete>
            <div class="d-flex align-start text-caption text-grey-darken-1">
              <v-icon icon="mdi-information-outline" size="16" class="mr-2 mt-1"></v-icon>
              A temporary password will be automatically generated and sent to the student.
            </div>
          </v-form>
        </v-card-text>

        <v-divider></v-divider>
        <v-card-actions class="pa-6">
          <v-btn  @click="showAddModal = false" variant="text">Cancel</v-btn>
          <v-spacer></v-spacer>
          <v-btn
            color="primary"
            @click="submitAddStudent"
            :loading="saving"
            :disabled="!newStudent.name || !newStudent.email"
            elevation="0"
            
            size="large"
           class="px-6" variant="flat" rounded="lg">Create Student</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>

<script setup>
import { useDisplay } from 'vuetify';
import ManualEnrollModal from '@/components/enrollments/ManualEnrollModal.vue';

const api = useApi();
const authStore = useAuthStore();
const { smAndDown } = useDisplay();

const loading = ref(false);
const exporting = ref(false);
const enrollModal = ref(false);
const students = ref([]);
const totalStudents = ref(0);
const itemsPerPage = ref(25);
const currentPage = ref(1);

const filters = ref({
  search: '',
  status: null,
  paymentStatus: null,
  studyMode: null,
  courseId: null,
  startDate: '',
  endDate: ''
});

const showAddModal = ref(false);
const saving = ref(false);
const newStudent = ref({ name: '', email: '', role: 'student', course_ids: [] });
const courses = ref([]);

const submitAddStudent = async () => {
  saving.value = true;
  try {
    await api.post('/admin/users', newStudent.value);
    showAddModal.value = false;
    newStudent.value = { name: '', email: '', role: 'student', course_ids: [] };
    fetchStudents();
  } catch (err) {
    console.error('Failed to create student:', err);
    alert('Failed to create student. Make sure the email is unique.');
  } finally {
    saving.value = false;
  }
};

const headers = computed(() => {
  const cols = [
    { title: 'Student', key: 'name', align: 'start' },
    { title: 'College / Company', key: 'institution', align: 'start', sortable: false },
    { title: 'Courses', key: 'courses', align: 'start', sortable: false }
  ];
  if (authStore.userRole !== 'finance_staff') {
    cols.push({ title: 'Avg. Progress', key: 'progress', align: 'center' });
  }
  cols.push(
    { title: 'Status', key: 'status', align: 'center' },
    { title: 'Joined Date', key: 'created_at', align: 'center', value: v => new Date(v.created_at).toLocaleDateString() },
    { title: 'Actions', key: 'actions', align: 'end', sortable: false }
  );
  return cols;
});

const fetchStudents = async () => {
  loading.value = true;
  try {
    const params = {
      ...filters.value,
      page: currentPage.value,
      limit: itemsPerPage.value
    };
    const { data } = await api.get('/admin/students', { params });
    students.value = (data.students || []).map(s => ({
      ...s,
      enrolled_courses: s.enrolled_courses && typeof s.enrolled_courses === 'string' 
        ? s.enrolled_courses.split(',') 
        : (Array.isArray(s.enrolled_courses) ? s.enrolled_courses : [])
    }));
    totalStudents.value = data.total || 0;
  } catch (error) {
    console.error('Failed to fetch students:', error);
  } finally {
    loading.value = false;
  }
};

const fetchCourses = async () => {
  try {
    const res = await api.get('/admin/courses')
      .catch(() => api.get('/lms/courses'))
      .catch(() => api.get('/public/courses?all=true&limit=1000'));
    const list = Array.isArray(res.data) ? res.data : (res.data?.courses || []);
    courses.value = list.filter(c => c.status === 'published');
  } catch (error) {
    console.error('Failed to fetch courses:', error);
  }
};

let debounceTimeout;
const debouncedFetch = () => {
  clearTimeout(debounceTimeout);
  debounceTimeout = setTimeout(() => {
    currentPage.value = 1;
    fetchStudents();
  }, 500);
};

const onFilterChange = () => {
  currentPage.value = 1;
  fetchStudents();
};

const escapeCsvField = (value) => {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const exportCSV = async () => {
  exporting.value = true;
  try {
    const params = {
      ...filters.value,
      all: 'true'
    };
    const { data } = await api.get('/admin/students', { params });
    const rows = data.students || [];

    const csvHeaders = [
      'Student ID',
      'Name',
      'Email',
      'Phone',
      'College / Company',
      'Study Mode',
      'Courses',
      'Avg Progress (%)',
      'Status',
      'Payment Status',
      'Total Amount',
      'Amount Paid',
      'Remaining Amount',
      'Joined Date'
    ];

    const csvLines = [
      csvHeaders.map(escapeCsvField).join(','),
      ...rows.map((s) => {
        const coursesStr = Array.isArray(s.enrolled_courses)
          ? s.enrolled_courses.join('; ')
          : (s.enrolled_courses || '');
        const joinedDate = s.created_at ? new Date(s.created_at).toLocaleDateString() : '';
        return [
          s.student_id || '',
          s.name || '',
          s.email || '',
          s.phone || '',
          s.college_name || s.last_company || '',
          s.study_mode === 'offline' ? 'Offline' : 'Online',
          coursesStr,
          Math.round(s.avg_progress || 0),
          s.status || '',
          formatPaymentStatus(s.payment_status),
          Number(s.total_amount || 0),
          Number(s.amount_paid || 0),
          Number(s.remaining_amount || 0),
          joinedDate
        ].map(escapeCsvField).join(',');
      })
    ];

    const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateSuffix = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `students_export_${dateSuffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Failed to export students CSV:', error);
  } finally {
    exporting.value = false;
  }
};

const onOptionsUpdate = ({ page, itemsPerPage: limit }) => {
  currentPage.value = page;
  itemsPerPage.value = limit;
  fetchStudents();
};

const getStatusColor = (status) => {
  switch (status) {
    case 'active': return 'success';
    case 'suspended': return 'error';
    case 'inactive': return 'grey';
    default: return 'grey';
  }
};

const getPaymentColor = (status) => {
  switch (status) {
    case 'paid': return 'success';
    case 'partial': return 'warning';
    case 'pending': return 'error';
    default: return 'grey';
  }
};

const formatPaymentStatus = (status) => {
  switch (status) {
    case 'paid': return 'Fully Paid';
    case 'partial': return 'Partially Paid';
    case 'pending': return 'Pending Payment';
    default: return status || 'Unknown';
  }
};

const getInitials = (name) => name?.split(' ').map(n => n[0]).join('').toUpperCase() || '?';
const getAvatarColor = (name) => {
  const colors = ['#007AFF', '#AF52DE', '#FF9500', '#34C759', '#FF3B30'];
  return colors[(name?.charCodeAt(0) || 0) % colors.length];
};

onMounted(() => {
  fetchStudents();
  fetchCourses();
});

definePageMeta({
  layout: 'dashboard',
  middleware: ['auth', 'role'],
  role: ['super_admin', 'crm_agent', 'finance_staff']
});
</script>

<style scoped>
.student-table :deep(.v-data-table-footer) {
  border-top: 1px solid #e2e8f0;
}
</style>
