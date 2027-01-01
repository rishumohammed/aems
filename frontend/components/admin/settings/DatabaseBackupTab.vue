<template>
  <div>
    <div class="d-flex flex-wrap align-center justify-space-between gap-4 mb-6">
      <div>
        <h2 class="text-h6 font-weight-bold">Database Backups</h2>
        <p class="text-caption text-medium-emphasis mt-1">
          Automatic daily backups run at 2:00 AM. Only the last {{ retentionDays }} days of backups are retained; older files are automatically deleted.
        </p>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <AppButton
          variant="g"
          size="md"
          icon="mdi-broom"
          :loading="cleaning"
          @click="cleanupBackups"
        >
          Clean Old (&gt;{{ retentionDays }}d)
        </AppButton>
        <AppButton
          size="md"
          icon="mdi-database-plus-outline"
          :loading="runningBackup"
          @click="runBackupNow"
        >
          Backup Now
        </AppButton>
      </div>
    </div>

    <v-alert
      type="info"
      variant="tonal"
      rounded="xl"
      density="comfortable"
      class="mb-6"
      icon="mdi-information-outline"
    >
      <div class="text-body-2">
        <strong>7-Day Retention Policy:</strong> Backups older than <strong>{{ retentionDays }} days</strong> are automatically removed during scheduled and manual backups.
      </div>
    </v-alert>

    <v-card variant="outlined" rounded="xl" class="overflow-hidden">
      <v-data-table
        :headers="headers"
        :items="backups"
        :loading="loading"
        item-value="filename"
        hover
      >
        <template #item.filename="{ item }">
          <div class="d-flex align-center gap-2 py-2">
            <v-icon color="primary" size="20">mdi-file-code-outline</v-icon>
            <span class="font-weight-medium text-body-2">{{ item.filename }}</span>
          </div>
        </template>

        <template #item.size="{ item }">
          <span class="text-body-2">{{ formatSize(item.size) }}</span>
        </template>

        <template #item.createdAt="{ item }">
          <span class="text-body-2">{{ formatDate(item.createdAt) }}</span>
        </template>

        <template #item.expiresAt="{ item }">
          <v-chip size="small" color="secondary" variant="tonal">
            {{ formatDate(item.expiresAt) }}
          </v-chip>
        </template>

        <template #item.actions="{ item }">
          <div class="d-flex justify-end gap-2">
            <v-btn
              size="small"
              variant="tonal"
              color="primary"
              prepend-icon="mdi-download"
              :loading="downloadingFile === item.filename"
              @click="downloadBackup(item.filename)"
            >
              Download
            </v-btn>
            <v-btn
              size="small"
              variant="text"
              color="error"
              icon="mdi-delete-outline"
              :loading="deletingFile === item.filename"
              @click="deleteBackup(item.filename)"
            />
          </div>
        </template>

        <template #no-data>
          <div class="py-10 text-center text-medium-emphasis">
            <v-icon size="40" class="mb-2">mdi-database-off-outline</v-icon>
            <div class="text-body-2">No database backups found yet. Click "Backup Now" to create one.</div>
          </div>
        </template>
      </v-data-table>
    </v-card>

    <v-snackbar v-model="snackbar" :color="snackbarColor" rounded="lg" timeout="3500">
      {{ snackbarMessage }}
    </v-snackbar>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useApi } from '@/composables/useApi';

interface BackupItem {
  filename: string;
  size: number;
  createdAt: string;
  expiresAt: string;
}

const api = useApi();

const loading = ref(false);
const runningBackup = ref(false);
const cleaning = ref(false);
const downloadingFile = ref<string | null>(null);
const deletingFile = ref<string | null>(null);
const retentionDays = ref(7);
const backups = ref<BackupItem[]>([]);

const snackbar = ref(false);
const snackbarMessage = ref('');
const snackbarColor = ref<'success' | 'error' | 'info'>('success');

const headers = [
  { title: 'Backup File', key: 'filename' },
  { title: 'Size', key: 'size' },
  { title: 'Created At', key: 'createdAt' },
  { title: 'Auto-Deletes After', key: 'expiresAt' },
  { title: 'Actions', key: 'actions', sortable: false, align: 'end' as const },
];

const notify = (message: string, color: 'success' | 'error' | 'info' = 'success') => {
  snackbarMessage.value = message;
  snackbarColor.value = color;
  snackbar.value = true;
};

const fetchBackups = async () => {
  loading.value = true;
  try {
    const { data } = await api.get('/admin/backups');
    retentionDays.value = data.retentionDays || 7;
    backups.value = data.backups || [];
  } catch (err: any) {
    notify(err?.response?.data?.message || 'Failed to load backups', 'error');
  } finally {
    loading.value = false;
  }
};

const runBackupNow = async () => {
  runningBackup.value = true;
  try {
    const { data } = await api.post('/admin/backups/run');
    const deletedCount = data?.deletedFiles?.length || 0;
    const msg = deletedCount > 0
      ? `Backup created (${data.backup.filename}). Removed ${deletedCount} old backup(s).`
      : `Backup created: ${data.backup.filename}`;
    notify(msg, 'success');
    await fetchBackups();
  } catch (err: any) {
    notify(err?.response?.data?.message || 'Failed to create backup', 'error');
  } finally {
    runningBackup.value = false;
  }
};

const cleanupBackups = async () => {
  cleaning.value = true;
  try {
    const { data } = await api.post('/admin/backups/cleanup');
    notify(data.message || 'Cleanup completed', 'success');
    await fetchBackups();
  } catch (err: any) {
    notify(err?.response?.data?.message || 'Failed to clean up old backups', 'error');
  } finally {
    cleaning.value = false;
  }
};

const downloadBackup = async (filename: string) => {
  downloadingFile.value = filename;
  try {
    const response = await api.get(`/admin/backups/${encodeURIComponent(filename)}/download`, {
      responseType: 'blob',
    });
    const blob = new Blob([response.data], { type: 'application/sql' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.style.display = 'none';
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      link.remove();
      window.URL.revokeObjectURL(url);
    }, 5000);
  } catch (err: any) {
    let message = err?.response?.data?.message || 'Failed to download backup';
    if (err?.response?.data instanceof Blob) {
      try {
        const text = await err.response.data.text();
        const parsed = JSON.parse(text);
        if (parsed?.message) message = parsed.message;
      } catch {
        // keep fallback message
      }
    }
    notify(message, 'error');
  } finally {
    downloadingFile.value = null;
  }
};

const deleteBackup = async (filename: string) => {
  if (!confirm(`Delete backup "${filename}"?`)) return;
  deletingFile.value = filename;
  try {
    await api.delete(`/admin/backups/${encodeURIComponent(filename)}`);
    notify('Backup deleted successfully', 'success');
    await fetchBackups();
  } catch (err: any) {
    notify(err?.response?.data?.message || 'Failed to delete backup', 'error');
  } finally {
    deletingFile.value = null;
  }
};

const formatSize = (bytes: number) => {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
};

const formatDate = (iso: string) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleString();
};

onMounted(fetchBackups);
</script>

