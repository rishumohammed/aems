<template>
  <div class="register-page min-h-screen bg-grey-lighten-5 py-12">
    <v-container>
      <v-row justify="center">
        <v-col cols="12" md="8" lg="6">
          <div class="text-center mb-8">
            <img v-if="appLogo" :src="baseUrl + appLogo" :alt="instituteName" style="max-height: 56px; max-width: 200px; object-fit: contain;" class="mb-4" />
            <v-icon v-else icon="mdi-orbit" color="primary" size="48" class="mb-4"></v-icon>
            <h1 class="text-h4 font-weight-black mb-2">Create Your Account</h1>
            <p class="text-grey">Join {{ instituteName || 'Brix Certifications' }} and start your journey today</p>
          </div>

          <v-card rounded="xl" class="shadow-soft overflow-hidden border-0">
            <v-tabs v-model="roleTab" grow color="primary" class="bg-white border-b" show-arrows>
              <v-tab value="student">
                <v-icon start>mdi-account-school</v-icon>
                Student
              </v-tab>
              <v-tab value="tutor">
                <v-icon start>mdi-account-tie-voice</v-icon>
                Tutor / Instructor
              </v-tab>
              <v-tab value="employer">
                <v-icon start>mdi-domain</v-icon>
                Employer / Company
              </v-tab>
            </v-tabs>

            <v-window v-model="roleTab" class="pa-8 bg-white">
              <v-alert
                v-if="errorMessage"
                type="error"
                variant="tonal"
                rounded="lg"
                class="mb-6 text-body-2"
                closable
                @click:close="errorMessage = ''"
              >
                <div class="d-flex align-center justify-space-between flex-wrap ga-2">
                  <span>{{ errorMessage }}</span>
                  <v-btn
                    v-if="errorMessage.toLowerCase().includes('already exists') || errorMessage.toLowerCase().includes('log in')"
                    to="/login"
                    variant="flat"
                    color="error"
                    size="small"
                    rounded="pill"
                    class="text-none font-weight-bold"
                  >
                    Go to Log In
                  </v-btn>
                </div>
              </v-alert>

              <!-- Student Registration -->
              <v-window-item value="student">
                <div class="mb-6 pa-4 bg-blue-lighten-5 rounded-lg border-primary border-opacity-25 border">
                  <div class="d-flex align-center">
                    <v-icon color="primary" class="mr-3">mdi-information-outline</v-icon>
                    <p class="text-caption text-primary font-weight-bold mb-0">
                      Submit your application details below. Our academic counseling team will reach out to guide you through course selection, enrollment, and set up your student portal.
                    </p>
                  </div>
                </div>

                <v-form ref="studentForm" @submit.prevent="handleStudentRegister">
                  <v-row>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="student.name" label="Full Name" variant="outlined" rounded="lg" prepend-inner-icon="mdi-account-outline" :rules="[v => !!v || 'Name is required']"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="student.phone" label="Phone Number" variant="outlined" rounded="lg" prepend-inner-icon="mdi-phone-outline" :rules="[v => !!v || 'Phone is required']"></v-text-field>
                    </v-col>
                    <v-col cols="12">
                      <v-text-field v-model="student.email" label="Email Address" type="email" variant="outlined" rounded="lg" prepend-inner-icon="mdi-email-outline" :rules="[v => !!v || 'Email is required']" autocomplete="off"></v-text-field>
                    </v-col>
                    <v-col cols="12">
                      <v-autocomplete
                        v-model="student.course_interest_ids"
                        :items="availableCourses"
                        item-title="title"
                        item-value="id"
                        label="Courses of Interest"
                        placeholder="Search & select courses you are interested in..."
                        variant="outlined"
                        rounded="lg"
                        prepend-inner-icon="mdi-book-open-page-variant-outline"
                        multiple
                        chips
                        closable-chips
                      ></v-autocomplete>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-select v-model="student.education_level" :items="educationLevels" label="Education Level" variant="outlined" rounded="lg"></v-select>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field
                        v-model="student.college_name"
                        label="College / Institution Name *"
                        placeholder="e.g. University Name"
                        variant="outlined"
                        rounded="lg"
                        prepend-inner-icon="mdi-school-outline"
                        :rules="[v => !!(v && v.trim()) || 'College / Institution Name is required']"
                        required
                      ></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-select
                        v-model="student.gender"
                        :items="[
                          { title: 'Male', value: 'male' },
                          { title: 'Female', value: 'female' },
                          { title: 'Other', value: 'other' },
                          { title: 'Prefer not to say', value: 'prefer_not_to_say' }
                        ]"
                        label="Gender"
                        variant="outlined"
                        rounded="lg"
                      ></v-select>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field
                        v-model="student.date_of_birth"
                        label="Date of Birth"
                        type="date"
                        variant="outlined"
                        rounded="lg"
                      ></v-text-field>
                    </v-col>
                    <v-col cols="12">
                      <v-textarea
                        v-model="student.address"
                        label="Address / City"
                        placeholder="Enter your current city or address"
                        variant="outlined"
                        rounded="lg"
                        rows="2"
                        prepend-inner-icon="mdi-map-marker-outline"
                      ></v-textarea>
                    </v-col>
                  </v-row>

                  <v-btn type="submit" color="primary" block size="x-large" rounded="pill" class="mt-4 font-weight-black" :loading="loading">
                    Submit Registration
                  </v-btn>
                </v-form>
              </v-window-item>

              <!-- Tutor Registration -->
              <v-window-item value="tutor">
                <div class="mb-6 pa-4 bg-blue-lighten-5 rounded-lg border-primary border-opacity-25 border">
                  <div class="d-flex align-center">
                    <v-icon color="primary" class="mr-3">mdi-information-outline</v-icon>
                    <p class="text-caption text-primary font-weight-bold">Tutor profiles are manually reviewed by our team. You'll be notified via email once approved.</p>
                  </div>
                </div>

                <v-form ref="tutorForm" @submit.prevent="handleTutorRegister">
                  <v-row>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="tutor.name" label="Full Name" variant="outlined" rounded="lg" prepend-inner-icon="mdi-account-outline" :rules="[v => !!v || 'Name is required']"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="tutor.email" label="Email Address" type="email" variant="outlined" rounded="lg" prepend-inner-icon="mdi-email-outline" :rules="[v => !!v || 'Email is required']" autocomplete="off"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="tutor.password" label="Password" :type="showPassword ? 'text' : 'password'" variant="outlined" rounded="lg" prepend-inner-icon="mdi-lock-outline" :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'" @click:append-inner="showPassword = !showPassword" autocomplete="new-password"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="tutor.confirmPassword" label="Confirm Password" :type="showConfirmPassword ? 'text' : 'password'" variant="outlined" rounded="lg" prepend-inner-icon="mdi-lock-check-outline" :append-inner-icon="showConfirmPassword ? 'mdi-eye-off' : 'mdi-eye'" @click:append-inner="showConfirmPassword = !showConfirmPassword" autocomplete="new-password"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="tutor.qualification" label="Highest Qualification" variant="outlined" rounded="lg" placeholder="e.g. Masters in CS"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="tutor.specialization" label="Specialization" variant="outlined" rounded="lg" placeholder="e.g. Full Stack Web Development"></v-text-field>
                    </v-col>
                    <v-col cols="12">
                      <v-textarea v-model="tutor.experience" label="Teaching Experience" variant="outlined" rounded="lg" rows="3"></v-textarea>
                    </v-col>
                    <v-col cols="12">
                      <v-text-field v-model="tutor.linkedin_url" label="LinkedIn Profile URL" variant="outlined" rounded="lg" prepend-inner-icon="mdi-linkedin"></v-text-field>
                    </v-col>
                  </v-row>

                  <v-btn type="submit" color="primary" block size="x-large" rounded="pill" class="mt-4 font-weight-black" :loading="loading">
                    Submit Application
                  </v-btn>
                </v-form>
              </v-window-item>

              <!-- Employer Registration -->
              <v-window-item value="employer">
                <div class="mb-6 pa-4 bg-indigo-lighten-5 rounded-lg border-indigo border-opacity-25 border">
                  <div class="d-flex align-center">
                    <v-icon color="indigo" class="mr-3">mdi-information-outline</v-icon>
                    <p class="text-caption text-indigo font-weight-bold">Employer profiles are manually reviewed. You'll be notified via email once approved to start posting jobs.</p>
                  </div>
                </div>

                <v-form ref="employerForm" @submit.prevent="handleEmployerRegister">
                  <h3 class="text-subtitle-1 font-weight-bold mb-4 text-grey-darken-3">Account Details</h3>
                  <v-row>
                    <v-col cols="12" md="6">
                      <v-select v-model="employer.employer_role" :items="employerRoles" label="Your Role" variant="outlined" rounded="lg" color="primary" :rules="[v => !!v || 'Required']"></v-select>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="employer.contact_name" label="Full Name (Contact Person)" variant="outlined" rounded="lg" color="primary" prepend-inner-icon="mdi-account-outline" :rules="[v => !!v || 'Required']"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="employer.email" label="Work Email" type="email" variant="outlined" rounded="lg" color="primary" prepend-inner-icon="mdi-email-outline" :rules="[v => !!v || 'Required']" autocomplete="off"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="employer.phone" label="Phone Number" variant="outlined" rounded="lg" color="primary" prepend-inner-icon="mdi-phone-outline" :rules="[v => !!v || 'Required']"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="employer.password" label="Password" :type="showPassword ? 'text' : 'password'" variant="outlined" rounded="lg" color="primary" prepend-inner-icon="mdi-lock-outline" :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'" @click:append-inner="showPassword = !showPassword" :rules="[v => !!v || 'Required']" autocomplete="new-password"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="employer.confirmPassword" label="Confirm Password" :type="showConfirmPassword ? 'text' : 'password'" variant="outlined" rounded="lg" color="primary" prepend-inner-icon="mdi-lock-check-outline" :append-inner-icon="showConfirmPassword ? 'mdi-eye-off' : 'mdi-eye'" @click:append-inner="showConfirmPassword = !showConfirmPassword" :rules="[v => v === employer.password || 'Passwords do not match']" autocomplete="new-password"></v-text-field>
                    </v-col>
                  </v-row>

                  <v-divider class="my-6 opacity-20"></v-divider>
                  <h3 class="text-subtitle-1 font-weight-bold mb-4 text-grey-darken-3">Company Profile</h3>
                  
                  <v-text-field v-model="employer.company_name" label="Company Name" variant="outlined" rounded="lg" color="primary" prepend-inner-icon="mdi-domain" :rules="[v => !!v || 'Required']"></v-text-field>
                  
                  <v-row>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="employer.industry" label="Industry" variant="outlined" rounded="lg" color="primary"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-select v-model="employer.company_size" :items="companySizes" label="Company Size" variant="outlined" rounded="lg" color="primary"></v-select>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="employer.website" label="Website URL" variant="outlined" rounded="lg" color="primary" prepend-inner-icon="mdi-web"></v-text-field>
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-text-field v-model="employer.linkedin_url" label="LinkedIn URL" variant="outlined" rounded="lg" color="primary" prepend-inner-icon="mdi-linkedin"></v-text-field>
                    </v-col>
                  </v-row>

                  <v-textarea v-model="employer.address" label="Company Address" variant="outlined" rounded="lg" color="primary" rows="2" class="mt-2"></v-textarea>
                  <v-textarea v-model="employer.description" label="Brief Company Description" variant="outlined" rounded="lg" color="primary" rows="3"></v-textarea>

                  <v-btn type="submit" color="primary" block size="x-large" rounded="pill" class="mt-4 font-weight-black" :loading="loading">
                    Register as Employer
                  </v-btn>
                </v-form>
              </v-window-item>
            </v-window>

            <v-divider></v-divider>
            <div class="pa-6 text-center bg-grey-lighten-4">
              <span class="text-caption text-grey">Already have an account?</span>
              <v-btn to="/login" variant="text" color="primary" class="text-none font-weight-bold ml-1">Log In</v-btn>
            </div>
          </v-card>
        </v-col>
      </v-row>
    </v-container>

    <!-- Success Dialog -->
    <v-dialog v-model="successDialog" max-width="460" persistent>
      <v-card rounded="xl" class="pa-8 text-center">
        <v-icon color="success" size="64" class="mb-4">mdi-check-circle</v-icon>
        <h2 class="text-h5 font-weight-bold mb-2">{{ successDialogTitle }}</h2>
        <p class="text-body-1 text-medium-emphasis mb-6">{{ successMessage }}</p>
        <div v-if="roleTab === 'student'" class="d-flex flex-column ga-3">
          <v-btn
            :href="waLink"
            target="_blank"
            color="#25D366"
            class="text-white px-8 font-weight-bold"
            size="large"
            rounded="lg"
            prepend-icon="mdi-whatsapp"
          >
            Chat with us on WhatsApp
          </v-btn>
          <v-btn variant="text" block rounded="pill" size="small" color="grey" @click="navigateTo('/')">
            Back to Home
          </v-btn>
        </div>
        <v-btn v-else color="primary" block rounded="pill" size="large" @click="navigateTo('/login')">Go to Login</v-btn>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
definePageMeta({
  layout: false
});

const config = useRuntimeConfig();
const baseUrl = computed(() => config.public.apiBase.replace('/api', ''));
const instituteName = useState('instituteName');
const appLogo = useState('appLogo');

const api = useApi();
const { generateWALink } = useWhatsApp();
const waLink = ref('');
const roleTab = ref('student');
const studentForm = ref(null);
const loading = ref(false);
const errorMessage = ref('');
const successDialog = ref(false);
const successDialogTitle = ref('Registration Received!');
const successMessage = ref('');
const showPassword = ref(false);
const showConfirmPassword = ref(false);

watch(roleTab, () => {
  errorMessage.value = '';
});

const student = reactive({
  name: '',
  email: '',
  phone: '',
  course_interest_ids: [],
  education_level: '',
  college_name: '',
  gender: 'prefer_not_to_say',
  date_of_birth: '',
  address: ''
});

const educationLevels = ref([]);
const availableCourses = ref([]);

const tutor = reactive({
  name: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
  qualification: '',
  specialization: '',
  experience: '',
  skills: '',
  linkedin_url: ''
});

const employer = reactive({
  employer_role: 'employer',
  contact_name: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
  company_name: '',
  industry: '',
  company_size: '',
  website: '',
  linkedin_url: '',
  address: '',
  description: ''
});

const employerRoles = [
  { title: 'Employer', value: 'employer' },
  { title: 'Recruiter', value: 'recruiter' },
  { title: 'Hiring Manager', value: 'hiring_manager' },
  { title: 'Company HR', value: 'company_hr' }
];

const companySizes = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'];

const predefinedSkills = [
  'Software Development', 'Web Development', 'Mobile App Development', 'UI/UX Design',
  'Data Science', 'Artificial Intelligence', 'Machine Learning', 'Cyber Security',
  'Digital Marketing', 'Finance', 'Accounting', 'HR', 'Sales', 'Customer Support',
  'Content Writing', 'Business Development', 'Operations', 'Project Management'
];

const handleStudentRegister = async () => {
  errorMessage.value = '';
  if (studentForm.value) {
    const { valid } = await studentForm.value.validate();
    if (!valid) return;
  }
  if (!student.college_name || !student.college_name.trim()) {
    errorMessage.value = 'College / Institution Name is required.';
    return;
  }
  loading.value = true;
  try {
    const { data } = await api.post('/public/leads', {
      name: student.name,
      email: student.email,
      phone: student.phone,
      source: 'website_registration',
      course_interest_ids: student.course_interest_ids,
      education_level: student.education_level,
      college_name: student.college_name,
      gender: student.gender,
      date_of_birth: student.date_of_birth,
      address: student.address,
      notes: 'Registered via public website student form'
    });
    successDialogTitle.value = 'Enquiry Received!';
    successMessage.value = 'Your application is under verification. Once our team verify and accept your application we will share your credential via email.';
    waLink.value = generateWALink(
      student.phone,
      'Hi, I just submitted an enquiry on Brix Certifications and would like to know more.'
    );
    successDialog.value = true;
  } catch (err) {
    errorMessage.value = err.response?.data?.message || 'Registration failed. Please check your details and try again.';
  } finally {
    loading.value = false;
  }
};

const handleTutorRegister = async () => {
  errorMessage.value = '';
  loading.value = true;
  try {
    const { data } = await api.post('/auth/register/tutor', tutor);
    successDialogTitle.value = 'Application Under Review';
    successMessage.value = data.message;
    successDialog.value = true;
  } catch (err) {
    errorMessage.value = err.response?.data?.message || 'Registration failed. Please check your details and try again.';
  } finally {
    loading.value = false;
  }
};

const handleEmployerRegister = async () => {
  errorMessage.value = '';
  loading.value = true;
  try {
    const { data } = await api.post('/employers/register', employer);
    successDialogTitle.value = 'Application Under Review';
    successMessage.value = data?.message || "Thank you for registering. Our team will verify your account shortly. You will receive an email once your account is active.";
    successDialog.value = true;
  } catch (err) {
    errorMessage.value = err.response?.data?.message || 'Registration failed. Please check your details and try again.';
  } finally {
    loading.value = false;
  }
};

onMounted(async () => {
  try {
    const config = useRuntimeConfig();
    const data = await $fetch(`${config.public.apiBase}/public/config`);
    if (data && data.education_levels) {
      educationLevels.value = data.education_levels.split(',').map((s) => s.trim()).filter(Boolean);
      if (educationLevels.value.length > 0) {
        student.education_level = educationLevels.value[0];
      }
    } else {
      educationLevels.value = ['High School', 'Bachelor\'s', 'Master\'s', 'PhD', 'Self-Taught'];
      student.education_level = 'Bachelor\'s';
    }
  } catch (err) {
    console.error('Failed to load education levels:', err);
    educationLevels.value = ['High School', 'Bachelor\'s', 'Master\'s', 'PhD', 'Self-Taught'];
    student.education_level = 'Bachelor\'s';
  }

  try {
    const coursesRes = await api.get('/public/courses?all=true&limit=1000');
    const courseList = coursesRes.data?.courses || coursesRes.data || [];
    availableCourses.value = courseList.map((c) => ({
      id: c.id,
      title: c.title
    }));
  } catch (err) {
    console.error('Failed to load courses:', err);
  }
});
</script>

<style scoped>
.register-page {
  background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
}
.shadow-soft {
  border: 1px solid var(--border);
  
}
</style>
