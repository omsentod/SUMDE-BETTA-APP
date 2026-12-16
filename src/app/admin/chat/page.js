'use client';

import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import * as Ably from 'ably';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';
import { playChatNotificationSound } from '@/lib/notificationSound';
import { startTabTitleFlash } from '@/lib/tabFlashing';
import UserAvatar from '@/components/UserAvatar';
import ChatMessageBubble from './ChatMessageBubble';
import ChatSettingsTab from './ChatSettingsTab';
import ChatTemplatesTab from './ChatTemplatesTab';
import CustomerInfoPanel from './CustomerInfoPanel';
import MobileActionSheet from './MobileActionSheet';
import {
  buildQuickReplies,
  DEFAULT_SELLER_REPLIES,
  formatDateDivider,
  formatRelativeTime,
  generateAdminTempId,
  getCustomerFallback,
  getEmptyConvoCopy,
  isSameCalendarDay,
} from './chatUtils';
import styles from './chat.module.css';

function AdminChatInner() {
  const { currentUser, isLoading: authLoading } = useAuth();
  const { toast, confirmDialog } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  const canView = canUser(currentUser, 'chat:view');
  const canReply = canUser(currentUser, ['chat:reply', 'chat:manage']);
  const canTemplates = canUser(currentUser, ['chat:templates', 'chat:manage']);
  const canSettings = canUser(currentUser, ['chat:settings', 'chat:manage']);

  const [activeTab, setActiveTab] = useState('inbox'); // 'inbox' | 'templates' | 'settings'

  useEffect(() => {
    if (!authLoading && (!currentUser || !canView)) {
      const fallback =
        getFirstAccessibleAdminRoute((p) => canUser(currentUser, p)) || '/customer/dashboard';
      router.push(fallback);
    }
  }, [currentUser, authLoading, canView, router]);

  // ==========================================
  // STATE TAB 1: INBOX & PESAN
  // ==========================================
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [activeConvo, setActiveConvo] = useState(null);
  const [messages, setMessages] = useState([]);
  const [replyText, setReplyText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'OPEN' | 'CLOSED'
  const [loadingConvos, setLoadingConvos] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const messagesScrollRef = useRef(null);
  const messagesEndRef = useRef(null);
  const replyInputRef = useRef(null);

  // WhatsApp-Style Feature States (Edit, Delete, Multi-Select)
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [editingMessage, setEditingMessage] = useState(null); // { id, message }
  const [activeMenuMessageId, setActiveMenuMessageId] = useState(null);

  // Mobile/Tablet Bottom Sheet States
  const [customerSheetOpen, setCustomerSheetOpen] = useState(false);
  const [mobileActionMessage, setMobileActionMessage] = useState(null);
  const [quickReplySheetOpen, setQuickReplySheetOpen] = useState(false);

  const convoChannelRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  // Quick reply (Balasan Cepat Penjual) untuk admin saat membalas
  const [quickReplies, setQuickReplies] = useState(DEFAULT_SELLER_REPLIES);

  // ==========================================
  // STATE TAB 2: KELOLA TEMPLATE PERTANYAAN & JAWABAN
  // ==========================================
  const [templates, setTemplates] = useState([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [templatePosFilter, setTemplatePosFilter] = useState('ALL');
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [templateForm, setTemplateForm] = useState({
    chipLabel: '',
    messageText: '',
    answerText: '',
    isAutoReply: true,
    targetPos: 'GLOBAL',
    sortOrder: 0,
    isActive: true,
  });
  const [savingTemplate, setSavingTemplate] = useState(false);

  // ==========================================
  // STATE TAB 3: PENGATURAN STATUS & JAM KERJA
  // ==========================================
  const [settings, setSettings] = useState({
    adminStatus: 'AUTO',
    computedStatus: 'ONLINE',
    operatingHoursStart: '08:00',
    operatingHoursEnd: '21:00',
    offlineMessage: '',
    emergencyWaNumber: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Auto scroll ke pesan terbawah
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Muat status operasional
  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/chat/settings');
      if (res.ok) {
        const data = await res.json();
        setSettings(data);
      }
    } catch (err) {
      console.warn('Gagal memuat status chat:', err.message);
    }
  }, []);

  // Polling berkala tiap 15 detik agar status operasional & kehadiran admin selalu realtime
  useEffect(() => {
    const timer = setInterval(() => {
      fetchSettings();
    }, 15000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchSettings();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchSettings]);

  // Muat daftar percakapan
  const fetchConversations = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL' && statusFilter !== 'UNREAD') {
        params.set('status', statusFilter);
      }
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const res = await fetch(`/api/admin/chat/conversations?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setConversations(data.conversations || []);
      }
    } catch (err) {
      console.error('Gagal fetch percakapan:', err.message);
    } finally {
      setLoadingConvos(false);
    }
  }, [statusFilter, searchQuery]);

  // Muat detail percakapan terpilih
  const fetchActiveConversation = useCallback(async (convoId) => {
    if (!convoId) return;
    setLoadingMessages(true);
    try {
      const res = await fetch(`/api/admin/chat/conversations/${convoId}`);
      if (res.ok) {
        const data = await res.json();
        setActiveConvo(data.conversation);
        setMessages(data.messages || []);

        // Tandai telah dibaca oleh admin
        fetch(`/api/admin/chat/conversations/${convoId}/read`, { method: 'POST' }).catch(() => {});
        // Update badge unread lokal
        setConversations((prev) =>
          prev.map((c) => (c.id === convoId ? { ...c, unreadAdminCount: 0 } : c))
        );
      }
    } catch (err) {
      console.error('Gagal fetch pesan:', err.message);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const handleSelectConversation = useCallback(
    (id) => {
      setSelectedId(id);
      setIsSelectionMode(false);
      setSelectedIds(new Set());
      setEditingMessage(null);
      setActiveMenuMessageId(null);
      setMobileActionMessage(null);
      setCustomerSheetOpen(false);
      setQuickReplySheetOpen(false);
      setShowScrollBottom(false);
      setReplyText('');
      fetchActiveConversation(id);
    },
    [fetchActiveConversation]
  );

  // Kembali ke daftar percakapan (khusus navigasi mobile master-detail)
  const handleBackToList = useCallback(() => {
    setSelectedId(null);
    setActiveConvo(null);
    setMessages([]);
    setIsSelectionMode(false);
    setSelectedIds(new Set());
    setEditingMessage(null);
    setActiveMenuMessageId(null);
    setMobileActionMessage(null);
    setCustomerSheetOpen(false);
    setQuickReplySheetOpen(false);
    setShowScrollBottom(false);
    setReplyText('');
  }, []);

  // Buka obrolan langsung dari query ?select=... atau ?conversationId=...
  const queryConvoId = searchParams.get('select') || searchParams.get('conversationId');
  const [prevQueryConvoId, setPrevQueryConvoId] = useState(null);
  if (canView && queryConvoId && queryConvoId !== prevQueryConvoId) {
    setPrevQueryConvoId(queryConvoId);
    setActiveTab('inbox');
    setSelectedId(queryConvoId);
  }

  useEffect(() => {
    if (!canView || !prevQueryConvoId) return;
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (!cancelled) {
        fetchActiveConversation(prevQueryConvoId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canView, prevQueryConvoId, fetchActiveConversation]);

  // Muat daftar template pertanyaan untuk Tab 2 dan untuk quick reply di Tab 1
  const fetchTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const res = await fetch('/api/admin/chat/templates');
      if (res.ok) {
        const data = await res.json();
        setTemplates(data.templates || []);
        setQuickReplies(buildQuickReplies(data.templates));
      }
    } catch (err) {
      console.error('Gagal fetch templates:', err.message);
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

  // Inisialisasi awal aman tanpa cascading render
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const params = new URLSearchParams();
        if (statusFilter !== 'ALL' && statusFilter !== 'UNREAD') {
          params.set('status', statusFilter);
        }
        if (searchQuery.trim()) params.set('q', searchQuery.trim());

        const [sRes, cRes, tRes] = await Promise.all([
          fetch('/api/chat/settings'),
          fetch(`/api/admin/chat/conversations?${params.toString()}`),
          fetch('/api/admin/chat/templates'),
        ]);

        if (cancelled) return;
        if (sRes.ok) {
          const s = await sRes.json();
          setSettings(s);
        }
        if (cRes.ok) {
          const c = await cRes.json();
          setConversations(c.conversations || []);
        }
        if (tRes.ok) {
          const t = await tRes.json();
          setTemplates(t.templates || []);
          setQuickReplies(buildQuickReplies(t.templates));
        }
      } catch (err) {
        console.warn('Gagal memuat data chat:', err.message);
      } finally {
        if (!cancelled) setLoadingConvos(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [statusFilter, searchQuery]);

  // Auto scroll saat pesan berubah
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Auto-resize composer textarea sesuai panjang teks balasan (hingga ~6 baris)
  useEffect(() => {
    const el = replyInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [replyText]);

  const handleOpenCustomerSheetOnCompact = () => {
    if (typeof window !== 'undefined' && window.innerWidth <= 1024) {
      setCustomerSheetOpen(true);
    }
  };

  const handleMessagesScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 140);
  };

  // Ref stabil untuk callback realtime agar koneksi Ably tidak reconnect saat filter/search berubah
  const fetchConversationsRef = useRef(fetchConversations);
  const currentUserNameRef = useRef(currentUser?.name);

  useEffect(() => {
    fetchConversationsRef.current = fetchConversations;
  }, [fetchConversations]);

  useEffect(() => {
    currentUserNameRef.current = currentUser?.name;
  }, [currentUser?.name]);

  // Setup koneksi Ably Realtime untuk Admin
  useEffect(() => {
    let cancelled = false;
    let ablyClient = null;
    let adminChannel = null;
    let convoChannel = null;
    let statusChannel = null;

    async function initAbly() {
      try {
        const statusRes = await fetch('/api/ably/status');
        if (!statusRes.ok || cancelled) return;
        const { enabled } = await statusRes.json();
        if (!enabled || cancelled) return;

        ablyClient = new Ably.Realtime({
          authUrl: '/api/chat/auth',
          authMethod: 'GET',
        });
        ablyClient.connection.on(['failed', 'suspended', 'disconnected', 'closed'], () => {});

        if (cancelled) {
          try {
            ablyClient?.close();
          } catch {}
          return;
        }

        // 1. Subscribe channel global admin untuk notif chat masuk baru & status update
        adminChannel = ablyClient.channels.get('admin:chat');
        adminChannel
          .subscribe('new-inbound-chat', () => {
            if (!cancelled) {
              fetchConversationsRef.current?.();
              playChatNotificationSound();
              if (typeof document !== 'undefined' && document.hidden) {
                startTabTitleFlash();
              }
            }
          })
          .catch(() => {});
        adminChannel
          .subscribe('status-update', (msgEvent) => {
            if (!cancelled && msgEvent?.data) {
              setSettings((prev) => ({ ...prev, ...msgEvent.data }));
            }
          })
          .catch(() => {});

        // 2. Subscribe channel status chat umum
        statusChannel = ablyClient.channels.get('chat:status');
        statusChannel
          .subscribe('status-update', (msgEvent) => {
            if (!cancelled && msgEvent?.data) {
              setSettings((prev) => ({ ...prev, ...msgEvent.data }));
            }
          })
          .catch(() => {});

        // 3. Subscribe channel percakapan aktif jika ada obrolan yang dibuka
        if (selectedId) {
          convoChannel = ablyClient.channels.get(`chat:${selectedId}`);
          convoChannelRef.current = convoChannel;

          convoChannel
            .publish('admin-presence', {
              isViewing: true,
              adminName: currentUserNameRef.current || 'Admin',
            })
            .catch(() => {});

          convoChannel
            .subscribe('new-message', (msgEvent) => {
              if (cancelled) return;
              const incoming = msgEvent.data;
              if (incoming) {
                setMessages((prev) => {
                  if (prev.some((m) => m.id === incoming.id)) return prev;

                  const tempIdx = prev.findIndex(
                    (m) =>
                      String(m.id).startsWith('temp_admin_') &&
                      m.message === incoming.message
                  );
                  if (tempIdx !== -1) {
                    const next = [...prev];
                    next[tempIdx] = incoming;
                    return next;
                  }

                  return [...prev, incoming];
                });

                if (incoming.senderRole === 'CUSTOMER') {
                  playChatNotificationSound();
                  if (typeof document !== 'undefined' && document.hidden) {
                    startTabTitleFlash();
                  }
                  fetch(`/api/admin/chat/conversations/${selectedId}/read`, {
                    method: 'POST',
                  }).catch(() => {});
                }
              }
            })
            .catch(() => {});

          convoChannel
            .subscribe('message-updated', (msgEvent) => {
              if (cancelled) return;
              const updated = msgEvent?.data;
              if (updated?.id) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === updated.id
                      ? {
                          ...m,
                          message: updated.message,
                          isEdited: true,
                          editedAt: updated.editedAt || new Date().toISOString(),
                        }
                      : m
                  )
                );
              }
            })
            .catch(() => {});

          convoChannel
            .subscribe('message-deleted', (msgEvent) => {
              if (cancelled) return;
              const deleted = msgEvent?.data;
              if (deleted?.id) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === deleted.id
                      ? {
                          ...m,
                          isDeleted: true,
                          message: 'Pesan ini telah dihapus',
                          attachedType: null,
                          attachedId: null,
                          attachedMeta: null,
                          deletedAt: deleted.deletedAt || new Date().toISOString(),
                        }
                      : m
                  )
                );
              }
            })
            .catch(() => {});

          convoChannel
            .subscribe('messages-deleted', (msgEvent) => {
              if (cancelled) return;
              const ids = msgEvent?.data?.ids;
              if (Array.isArray(ids)) {
                const idSet = new Set(ids);
                setMessages((prev) =>
                  prev.map((m) =>
                    idSet.has(m.id)
                      ? {
                          ...m,
                          isDeleted: true,
                          message: 'Pesan ini telah dihapus',
                          attachedType: null,
                          attachedId: null,
                          attachedMeta: null,
                          deletedAt: new Date().toISOString(),
                        }
                      : m
                  )
                );
              }
            })
            .catch(() => {});
        }
      } catch (err) {
        console.warn('Ably admin init fallback:', err.message);
      }
    }

    initAbly();

    let presenceTimer = null;
    if (selectedId) {
      presenceTimer = setInterval(() => {
        if (!cancelled && convoChannelRef.current) {
          convoChannelRef.current
            .publish('admin-presence', {
              isViewing: true,
              adminName: currentUserNameRef.current || 'Admin',
            })
            .catch(() => {});
        }
      }, 20000);
    }

    return () => {
      cancelled = true;
      if (presenceTimer) clearInterval(presenceTimer);
      if (convoChannelRef.current) {
        convoChannelRef.current.publish('admin-presence', { isViewing: false }).catch(() => {});
        convoChannelRef.current = null;
      }
      try {
        adminChannel?.unsubscribe();
      } catch {}
      try {
        statusChannel?.unsubscribe();
      } catch {}
      try {
        convoChannel?.unsubscribe();
      } catch {}
      try {
        ablyClient?.close();
      } catch {}
    };
  }, [selectedId]);

  // Tutup menu popover pesan jika klik di luar
  useEffect(() => {
    if (!activeMenuMessageId) return;
    const handleOutside = () => setActiveMenuMessageId(null);
    window.addEventListener('click', handleOutside);
    return () => window.removeEventListener('click', handleOutside);
  }, [activeMenuMessageId]);

  // Tombol Escape untuk membatalkan seleksi atau mode edit
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (activeMenuMessageId) {
          setActiveMenuMessageId(null);
        } else if (isSelectionMode) {
          setIsSelectionMode(false);
          setSelectedIds(new Set());
        } else if (editingMessage) {
          setEditingMessage(null);
          setReplyText('');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeMenuMessageId, isSelectionMode, editingMessage]);

  // ==========================================
  // WHATSAPP FEATURE HANDLERS (EDIT, SELECT, DELETE)
  // ==========================================
  const handleStartEdit = (msg) => {
    setEditingMessage({ id: msg.id, message: msg.message });
    setReplyText(msg.message);
    setActiveMenuMessageId(null);
    setMobileActionMessage(null);
    setTimeout(() => {
      replyInputRef.current?.focus();
    }, 50);
  };

  const handleCancelEdit = () => {
    setEditingMessage(null);
    setReplyText('');
  };

  const handleCopyTextWithToast = (text, customSuccessMessage = 'Teks pesan berhasil disalin.') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard && text) {
      navigator.clipboard.writeText(text);
      toast.success(customSuccessMessage);
    }
    setActiveMenuMessageId(null);
    setMobileActionMessage(null);
  };

  const handleEnterSelectMode = (initialId) => {
    setIsSelectionMode(true);
    setSelectedIds(new Set([initialId]));
    setActiveMenuMessageId(null);
    setMobileActionMessage(null);
  };

  const handleToggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleExitSelectMode = () => {
    setIsSelectionMode(false);
    setSelectedIds(new Set());
  };

  const handleCopySelected = () => {
    const selectedMsgs = messages.filter((m) => selectedIds.has(m.id) && !m.isDeleted);
    if (selectedMsgs.length === 0) {
      toast.info('Tidak ada teks pesan untuk disalin.');
      return;
    }
    const combined = selectedMsgs.map((m) => m.message).join('\n\n');
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(combined);
      toast.success(`${selectedMsgs.length} pesan berhasil disalin.`);
    }
    handleExitSelectMode();
  };

  const handleTriggerSingleDelete = async (msgId) => {
    setActiveMenuMessageId(null);
    setMobileActionMessage(null);
    const ok = await confirmDialog({
      title: 'Hapus Pesan?',
      message: 'Pesan ini akan dihapus untuk semua orang dalam obrolan.',
      confirmText: 'Hapus untuk Semua',
      cancelText: 'Batal',
      isDanger: true,
    });
    if (!ok) return;

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              isDeleted: true,
              message: 'Pesan ini telah dihapus',
              attachedType: null,
              attachedId: null,
              attachedMeta: null,
              deletedAt: new Date().toISOString(),
            }
          : m
      )
    );

    try {
      const res = await fetch(`/api/chat/messages/${msgId}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Gagal menghapus pesan.');
      } else {
        toast.success('Pesan berhasil dihapus.');
      }
    } catch {
      toast.error('Gagal menghubungi server saat menghapus pesan.');
    }
  };

  const handleTriggerBatchDelete = async () => {
    const idsArray = Array.from(selectedIds);
    if (idsArray.length === 0) return;

    const ok = await confirmDialog({
      title: `Hapus ${idsArray.length} Pesan?`,
      message: `${idsArray.length} pesan terpilih akan dihapus untuk semua orang.`,
      confirmText: 'Hapus Semua',
      cancelText: 'Batal',
      isDanger: true,
    });
    if (!ok) return;

    const idSet = new Set(idsArray);
    setMessages((prev) =>
      prev.map((m) =>
        idSet.has(m.id)
          ? {
              ...m,
              isDeleted: true,
              message: 'Pesan ini telah dihapus',
              attachedType: null,
              attachedId: null,
              attachedMeta: null,
              deletedAt: new Date().toISOString(),
            }
          : m
      )
    );
    handleExitSelectMode();

    try {
      const res = await fetch('/api/chat/messages/batch-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageIds: idsArray }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Gagal menghapus pesan terpilih.');
      } else {
        toast.success(`${idsArray.length} pesan berhasil dihapus.`);
      }
    } catch {
      toast.error('Gagal menghubungi server saat memproses hapus banyak pesan.');
    }
  };

  // Handler saat admin mengetik balasan (Kirim sinyal typing indicator ke customer)
  const handleReplyTextChange = (e) => {
    const val = e.target.value;
    setReplyText(val);

    if (convoChannelRef.current && selectedId) {
      convoChannelRef.current.publish('admin-typing', { isTyping: true }).catch(() => {});

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        convoChannelRef.current?.publish('admin-typing', { isTyping: false }).catch(() => {});
      }, 2500);
    }
  };

  // Sisipkan teks balasan cepat dari chip desktop atau bottom sheet mobile
  const handleInsertQuickReply = (answerText) => {
    setReplyText((prev) => (prev ? `${prev} ${answerText}` : answerText));
    setQuickReplySheetOpen(false);
    setTimeout(() => {
      replyInputRef.current?.focus();
    }, 60);
  };

  // Mengirim balasan admin
  const handleSendReply = async (e) => {
    e?.preventDefault();
    const text = replyText.trim();
    if (!text || !selectedId || sending) return;

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (convoChannelRef.current) {
      convoChannelRef.current.publish('admin-typing', { isTyping: false }).catch(() => {});
    }

    // A. JIKA SEDANG MODE EDIT PESAN
    if (editingMessage) {
      const editId = editingMessage.id;
      setSending(true);
      setEditingMessage(null);
      setReplyText('');

      setMessages((prev) =>
        prev.map((m) =>
          m.id === editId
            ? {
                ...m,
                message: text,
                isEdited: true,
                editedAt: new Date().toISOString(),
              }
            : m
        )
      );

      try {
        const res = await fetch(`/api/chat/messages/${editId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text }),
        });
        if (res.ok) {
          toast.success('Pesan berhasil diperbarui.');
        } else {
          const err = await res.json().catch(() => ({}));
          toast.error(err.error || 'Gagal mengedit pesan.');
        }
      } catch {
        toast.error('Terjadi kendala saat mengedit pesan.');
      } finally {
        setSending(false);
      }
      return;
    }

    // B. JIKA MENGIRIM PESAN BARU
    setSending(true);
    setReplyText('');

    const tempId = generateAdminTempId();
    const optimisticMsg = {
      id: tempId,
      conversationId: selectedId,
      senderRole: 'ADMIN',
      message: text,
      attachedType: null,
      attachedId: null,
      attachedMeta: null,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const res = await fetch(`/api/admin/chat/conversations/${selectedId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.message) {
          setMessages((prev) => {
            const alreadyHasReal = prev.some((m) => m.id === data.message.id);
            if (alreadyHasReal) {
              return prev.filter((m) => m.id !== tempId);
            }
            return prev.map((m) => (m.id === tempId ? data.message : m));
          });
        }
        fetchConversations();
      } else {
        const err = await res.json().catch(() => ({}));
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setReplyText(text);
        toast.error(err.error || 'Gagal mengirim pesan');
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setReplyText(text);
      toast.error('Terjadi kendala jaringan saat mengirim balasan.');
    } finally {
      setSending(false);
    }
  };

  // Toggle status obrolan (OPEN <-> CLOSED)
  const handleToggleStatus = async () => {
    if (!activeConvo) return;
    const nextStatus = activeConvo.status === 'OPEN' ? 'CLOSED' : 'OPEN';

    try {
      const res = await fetch(`/api/admin/chat/conversations/${activeConvo.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });

      if (res.ok) {
        setActiveConvo((prev) => ({ ...prev, status: nextStatus }));
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConvo.id ? { ...c, status: nextStatus } : c))
        );
        toast.success(
          nextStatus === 'CLOSED'
            ? 'Percakapan ditandai selesai.'
            : 'Percakapan dibuka kembali.'
        );
      }
    } catch {
      toast.error('Gagal memperbarui status percakapan.');
    }
  };

  // ==========================================
  // HANDLERS TAB 2: TEMPLATE PERTANYAAN
  // ==========================================
  const handleOpenAddTemplate = () => {
    setEditingTemplate(null);
    setTemplateForm({
      chipLabel: '',
      messageText: '',
      answerText: '',
      isAutoReply: true,
      targetPos: 'GLOBAL',
      sortOrder: (templates.length + 1) * 10,
      isActive: true,
    });
    setTemplateModalOpen(true);
  };

  const handleOpenEditTemplate = (tmpl) => {
    setEditingTemplate(tmpl);
    setTemplateForm({
      chipLabel: tmpl.chipLabel,
      messageText: tmpl.messageText,
      answerText: tmpl.answerText || '',
      isAutoReply: typeof tmpl.isAutoReply === 'boolean' ? tmpl.isAutoReply : true,
      targetPos: tmpl.targetPos,
      sortOrder: tmpl.sortOrder || 0,
      isActive: tmpl.isActive,
    });
    setTemplateModalOpen(true);
  };

  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    if (!templateForm.chipLabel.trim() || !templateForm.messageText.trim()) {
      toast.error('Label dan isi teks pertanyaan wajib diisi.');
      return;
    }

    setSavingTemplate(true);
    try {
      const url = editingTemplate
        ? `/api/admin/chat/templates/${editingTemplate.id}`
        : '/api/admin/chat/templates';
      const method = editingTemplate ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(templateForm),
      });

      if (res.ok) {
        toast.success(
          editingTemplate
            ? 'Template berhasil diperbarui.'
            : 'Template baru berhasil ditambahkan.'
        );
        setTemplateModalOpen(false);
        fetchTemplates();
      } else {
        const err = await res.json();
        toast.error(err.error || 'Gagal menyimpan template.');
      }
    } catch {
      toast.error('Terjadi kendala saat menyimpan template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (tmpl) => {
    const ok = await confirmDialog({
      title: 'Hapus Template Pertanyaan',
      message: `Apakah Anda yakin ingin menghapus template "${tmpl.chipLabel}"?`,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      isDanger: true,
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/admin/chat/templates/${tmpl.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Template berhasil dihapus.');
        fetchTemplates();
      } else {
        toast.error('Gagal menghapus template.');
      }
    } catch {
      toast.error('Gagal menghapus template.');
    }
  };

  // ==========================================
  // HANDLERS TAB 3: PENGATURAN STATUS OPERASIONAL
  // ==========================================
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch('/api/chat/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });

      if (res.ok) {
        toast.success('Pengaturan chat & status operasional berhasil disimpan.');
        fetchSettings();
      } else {
        const err = await res.json();
        toast.error(err.error || 'Gagal menyimpan pengaturan.');
      }
    } catch {
      toast.error('Terjadi kendala saat menyimpan pengaturan.');
    } finally {
      setSavingSettings(false);
    }
  };

  const visibleConversations = useMemo(() => {
    if (statusFilter === 'UNREAD') {
      return conversations.filter((c) => (c.unreadAdminCount || 0) > 0);
    }
    return conversations;
  }, [conversations, statusFilter]);

  const totalUnread = conversations.reduce((acc, c) => acc + (c.unreadAdminCount || 0), 0);
  const emptyConvoCopy = getEmptyConvoCopy({ statusFilter, searchQuery });
  const isInboxTab = activeTab === 'inbox';
  const isInActiveMobileThread = isInboxTab && Boolean(selectedId);

  return (
    <div
      className={`${styles.container} ${
        isInboxTab ? styles.containerInbox : styles.containerPageScroll
      } ${isInActiveMobileThread ? styles.containerInThread : ''}`}
    >
      {/* Top Bar Header & Tab Navigation (diselaraskan dengan Admin Events & Products) */}
      <div className={styles.topBar}>
        <div className={styles.topBarHeaderRow}>
          <div className={styles.headerTitleBlock}>
            <span className={styles.headerEyebrow}>Layanan &amp; Komunikasi</span>
            <h1 className={styles.pageTitle}>Live Chat Pelanggan</h1>
          </div>

          <button
            type="button"
            onClick={() => {
              if (canSettings) {
                setActiveTab('settings');
                fetchSettings();
              }
            }}
            className={`${styles.statusIndicator} ${
              settings.computedStatus === 'ONLINE'
                ? styles.statusIndicatorOnline
                : settings.computedStatus === 'AWAY'
                ? styles.statusIndicatorAway
                : styles.statusIndicatorOffline
            }`}
            title={canSettings ? 'Kelola Status & Jam Kerja' : undefined}
          >
            <span className={styles.statusDot} />
            <span>
              {settings.computedStatus === 'AWAY' ? 'DI FARM' : settings.computedStatus}
            </span>
          </button>
        </div>

        <div className={styles.tabsRow} role="tablist" aria-label="Menu Live Chat">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'inbox'}
            className={`${styles.tabBtn} ${activeTab === 'inbox' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('inbox')}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <span>Obrolan Masuk</span>
            {totalUnread > 0 && <span className={styles.tabBadge}>{totalUnread}</span>}
          </button>

          {canTemplates && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'templates'}
              className={`${styles.tabBtn} ${activeTab === 'templates' ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTab('templates')}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
              <span>Template Q&amp;A</span>
              {templates.length > 0 && (
                <span className={styles.tabCountMuted}>{templates.length}</span>
              )}
            </button>
          )}

          {canSettings && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'settings'}
              className={`${styles.tabBtn} ${activeTab === 'settings' ? styles.tabBtnActive : ''}`}
              onClick={() => {
                setActiveTab('settings');
                fetchSettings();
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <span>Status &amp; Jam Kerja</span>
            </button>
          )}
        </div>
      </div>

      {/* ========================================================
          TAB 1: INBOX OBROLAN
          ======================================================== */}
      {activeTab === 'inbox' && (
        <div
          className={`${styles.inboxLayout} ${
            selectedId ? styles.inboxLayoutActiveChat : ''
          }`}
        >
          {/* Kolom Kiri: Daftar Percakapan */}
          <div className={styles.convoSidebar}>
            <div className={styles.convoFilterBar}>
              <div className={styles.searchWrap}>
                <svg
                  className={styles.searchIcon}
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  placeholder="Cari pelanggan atau email..."
                  className={styles.searchInput}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Cari percakapan pelanggan"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className={styles.searchClearBtn}
                    onClick={() => setSearchQuery('')}
                    aria-label="Hapus pencarian"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                )}
              </div>

              <div className={styles.filterChips}>
                <button
                  type="button"
                  className={`${styles.filterChip} ${
                    statusFilter === 'ALL' ? styles.filterChipActive : ''
                  }`}
                  onClick={() => setStatusFilter('ALL')}
                >
                  Semua
                </button>
                <button
                  type="button"
                  className={`${styles.filterChip} ${
                    statusFilter === 'UNREAD' ? styles.filterChipActive : ''
                  }`}
                  onClick={() => setStatusFilter('UNREAD')}
                >
                  Belum Dibaca
                </button>
                <button
                  type="button"
                  className={`${styles.filterChip} ${
                    statusFilter === 'OPEN' ? styles.filterChipActive : ''
                  }`}
                  onClick={() => setStatusFilter('OPEN')}
                >
                  Terbuka
                </button>
                <button
                  type="button"
                  className={`${styles.filterChip} ${
                    statusFilter === 'CLOSED' ? styles.filterChipActive : ''
                  }`}
                  onClick={() => setStatusFilter('CLOSED')}
                >
                  Selesai
                </button>
              </div>
            </div>

            <ul className={styles.convoList}>
              {loadingConvos ? (
                <li className={styles.emptyConversationState}>
                  <span className={styles.emptyStateSubtitle}>Memuat obrolan...</span>
                </li>
              ) : visibleConversations.length === 0 ? (
                <li className={styles.emptyConversationState}>
                  <svg className={styles.emptyStateIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  <div className={styles.emptyStateTitle}>{emptyConvoCopy.title}</div>
                  <div className={styles.emptyStateSubtitle}>{emptyConvoCopy.desc}</div>
                  {emptyConvoCopy.canReset && (
                    <button
                      type="button"
                      className={styles.emptyResetBtn}
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('ALL');
                      }}
                    >
                      Tampilkan Semua Obrolan
                    </button>
                  )}
                </li>
              ) : (
                visibleConversations.map((c) => {
                  const isSelected = c.id === selectedId;
                  const hasUnread = (c.unreadAdminCount || 0) > 0;

                  return (
                    <li
                      key={c.id}
                      className={`${styles.convoItem} ${
                        isSelected ? styles.convoItemActive : ''
                      } ${hasUnread ? styles.convoItemUnread : ''}`}
                      onClick={() => handleSelectConversation(c.id)}
                    >
                      <UserAvatar
                        user={{
                          name: c.customerName,
                          avatarUrl: c.avatarUrl,
                        }}
                        size="md"
                        className={styles.convoAvatar}
                        fallback={getCustomerFallback(c)}
                      />
                      <div className={styles.convoContent}>
                        <div className={styles.convoHeader}>
                          <span className={styles.convoName}>{c.customerName}</span>
                          <span className={styles.convoTime}>
                            {formatRelativeTime(c.lastMessageAt)}
                          </span>
                        </div>
                        <p className={styles.convoPreview}>
                          {c.lastSenderRole === 'ADMIN' ? 'Anda: ' : ''}
                          {c.lastMessagePreview || 'Percakapan baru'}
                        </p>
                        <div className={styles.convoMetaRow}>
                          <div className={styles.convoMetaLeft}>
                            {c.isGuest ? (
                              <span className={styles.guestBadge}>Tamu</span>
                            ) : (
                              <span className={styles.convoEmail}>{c.customerEmail}</span>
                            )}
                            {c.status === 'CLOSED' && (
                              <span className={styles.closedBadge}>Selesai</span>
                            )}
                          </div>
                          {c.unreadAdminCount > 0 && (
                            <span className={styles.unreadCount}>{c.unreadAdminCount}</span>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })
              )}
            </ul>
          </div>

          {/* Kolom Tengah: Thread Pesan */}
          <div className={styles.chatArea}>
            {selectedId && activeConvo ? (
              <>
                {/* Header Obrolan Aktif */}
                <div className={styles.chatHeader}>
                  <div className={styles.chatHeaderLeft}>
                    <button
                      type="button"
                      className={styles.mobileBackBtn}
                      onClick={handleBackToList}
                      aria-label="Kembali ke daftar obrolan"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="19" y1="12" x2="5" y2="12" />
                        <polyline points="12 19 5 12 12 5" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className={styles.chatHeaderIdentityBtn}
                      onClick={handleOpenCustomerSheetOnCompact}
                      title="Info Pelanggan"
                    >
                      <UserAvatar
                        user={{
                          name: activeConvo.customerName,
                          avatarUrl: activeConvo.avatarUrl,
                        }}
                        size="md"
                        className={styles.headerAvatar}
                        fallback={getCustomerFallback(activeConvo)}
                      />
                      <div className={styles.chatHeaderIdentityText}>
                        <div className={styles.chatHeaderNameRow}>
                          <h2 className={styles.chatHeaderName}>{activeConvo.customerName}</h2>
                          {activeConvo.status === 'CLOSED' && (
                            <span className={styles.headerClosedTag}>Selesai</span>
                          )}
                        </div>
                        <div className={styles.chatHeaderSubtitle}>
                          {activeConvo.isGuest
                            ? 'Pengunjung Tamu'
                            : activeConvo.customerEmail}
                          {activeConvo.customerPhone ? ` • ${activeConvo.customerPhone}` : ''}
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className={styles.chatHeaderActions}>
                    <button
                      type="button"
                      className={styles.infoToggleBtn}
                      onClick={() => setCustomerSheetOpen(true)}
                      aria-label="Info Pelanggan"
                      title="Profil & Riwayat Pesanan"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="16" x2="12" y2="12" />
                        <line x1="12" y1="8" x2="12.01" y2="8" />
                      </svg>
                      {activeConvo.totalOrdersCount > 0 && (
                        <span className={styles.mobileInfoDot} aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      className={`${styles.actionBtn} ${
                        activeConvo.status === 'OPEN' ? styles.actionBtnResolve : ''
                      }`}
                      onClick={handleToggleStatus}
                      aria-label={
                        activeConvo.status === 'OPEN'
                          ? 'Tandai Selesai'
                          : 'Buka Kembali Obrolan'
                      }
                    >
                      {activeConvo.status === 'OPEN' ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="1 4 1 10 7 10" />
                          <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                        </svg>
                      )}
                      <span className={styles.actionBtnLabelFull}>
                        {activeConvo.status === 'OPEN' ? 'Tandai Selesai' : 'Buka Kembali'}
                      </span>
                      <span className={styles.actionBtnLabelShort}>
                        {activeConvo.status === 'OPEN' ? 'Selesai' : 'Buka'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Bilah Seleksi Pesan Ala WhatsApp */}
                {isSelectionMode && (
                  <div className={styles.selectionBar}>
                    <div className={styles.selectionBarLeft}>
                      <button
                        type="button"
                        className={styles.selectionCloseBtn}
                        onClick={handleExitSelectMode}
                        title="Batal memilih (Esc)"
                        aria-label="Batal memilih"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                          <line x1="18" y1="6" x2="6" y2="18" />
                          <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      </button>
                      <span className={styles.selectionCount}>
                        {selectedIds.size} dipilih
                      </span>
                    </div>
                    <div className={styles.selectionBarRight}>
                      <button
                        type="button"
                        className={styles.selectionActionBtn}
                        onClick={handleCopySelected}
                        disabled={selectedIds.size === 0}
                        title="Salin pesan terpilih"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                        <span>Salin</span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.selectionActionBtn} ${styles.selectionDeleteBtn}`}
                        onClick={handleTriggerBatchDelete}
                        disabled={selectedIds.size === 0}
                        title="Hapus pesan terpilih"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Pesan Berjalan */}
                <div className={styles.messagesCanvasWrap}>
                  <div
                    ref={messagesScrollRef}
                    className={styles.messagesScroll}
                    onScroll={handleMessagesScroll}
                  >
                    {loadingMessages ? (
                      <div className={styles.emptyConversationState}>
                        <span className={styles.emptyStateSubtitle}>Memuat pesan...</span>
                      </div>
                    ) : messages.length === 0 ? (
                      <div className={styles.emptyConversationState}>
                        <div className={styles.emptyStateTitle}>Belum Ada Riwayat Pesan</div>
                        <div className={styles.emptyStateSubtitle}>
                          Kirim balasan pertama untuk menyapa pelanggan ini.
                        </div>
                      </div>
                    ) : (
                      messages.map((m, idx) => {
                        const prevMsg = idx > 0 ? messages[idx - 1] : null;
                        const nextMsg = idx < messages.length - 1 ? messages[idx + 1] : null;
                        const showDateDivider =
                          idx === 0 || !isSameCalendarDay(prevMsg?.createdAt, m.createdAt);
                        const isGroupedPrev = Boolean(
                          prevMsg &&
                            prevMsg.senderRole === m.senderRole &&
                            isSameCalendarDay(prevMsg.createdAt, m.createdAt)
                        );
                        const isGroupedNext = Boolean(
                          nextMsg &&
                            nextMsg.senderRole === m.senderRole &&
                            isSameCalendarDay(nextMsg.createdAt, m.createdAt)
                        );

                        return (
                          <Fragment key={`${m.id || 'msg'}-${idx}`}>
                            {showDateDivider && m.createdAt && (
                              <div className={styles.dateDividerWrap}>
                                <span className={styles.dateDividerPill}>
                                  {formatDateDivider(m.createdAt)}
                                </span>
                              </div>
                            )}
                            <ChatMessageBubble
                              message={m}
                              activeConvo={activeConvo}
                              currentUser={currentUser}
                              isSelectionMode={isSelectionMode}
                              isSelected={selectedIds.has(m.id)}
                              isMenuOpen={activeMenuMessageId === m.id}
                              isGroupedPrev={isGroupedPrev}
                              isGroupedNext={isGroupedNext}
                              onToggleSelect={handleToggleSelect}
                              onToggleDesktopMenu={(id) =>
                                setActiveMenuMessageId((prev) => (prev === id ? null : id))
                              }
                              onOpenMobileMenu={(msg) => setMobileActionMessage(msg)}
                              onStartEdit={handleStartEdit}
                              onCopyMessage={(text) => handleCopyTextWithToast(text)}
                              onEnterSelectMode={handleEnterSelectMode}
                              onTriggerSingleDelete={handleTriggerSingleDelete}
                            />
                          </Fragment>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {showScrollBottom && (
                    <button
                      type="button"
                      className={styles.scrollBottomFab}
                      onClick={scrollToBottom}
                      aria-label="Gulir ke pesan terbaru"
                      title="Pesan terbaru"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>
                  )}
                </div>

                {/* Komposer Pesan Balasan Ala WhatsApp */}
                <div className={styles.composerArea}>
                  {/* Banner Mode Edit Pesan ala WhatsApp */}
                  {editingMessage && (
                    <div className={styles.editingBanner}>
                      <div className={styles.editingBannerLeft}>
                        <div className={styles.editingBannerIcon}>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                        </div>
                        <div className={styles.editingBannerContent}>
                          <span className={styles.editingBannerTitle}>Mengedit pesan</span>
                          <span className={styles.editingBannerPreview}>
                            {editingMessage.message}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={styles.editingCancelBtn}
                        onClick={handleCancelEdit}
                        title="Batal edit (Esc)"
                        aria-label="Batal edit"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                          <line x1="18" y1="6" x2="6" y2="18" />
                          <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      </button>
                    </div>
                  )}

                  {/* Bilah Balasan Cepat Desktop */}
                  {canReply && !editingMessage && quickReplies.length > 0 && (
                    <div className={styles.quickTemplatesBar}>
                      <span className={styles.quickTemplatesBarTitle}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                        </svg>
                        Balasan Cepat:
                      </span>
                      {quickReplies.slice(0, 8).map((qr) => (
                        <button
                          key={qr.id}
                          type="button"
                          className={styles.quickTemplateChip}
                          onClick={() => handleInsertQuickReply(qr.answerText)}
                          title={qr.answerText}
                        >
                          {qr.chipLabel}
                        </button>
                      ))}
                    </div>
                  )}

                  {canReply ? (
                    <form className={styles.composerForm} onSubmit={handleSendReply}>
                      <div className={styles.composerInputPill}>
                        {!editingMessage && quickReplies.length > 0 && (
                          <button
                            type="button"
                            className={styles.pillQuickReplyBtn}
                            onClick={() => setQuickReplySheetOpen(true)}
                            title="Pilih Balasan Cepat"
                            aria-label="Pilih Balasan Cepat"
                          >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                            </svg>
                          </button>
                        )}

                        <textarea
                          ref={replyInputRef}
                          rows={1}
                          className={styles.composerTextarea}
                          placeholder={editingMessage ? 'Perbarui pesan...' : 'Ketik pesan...'}
                          value={replyText}
                          onChange={handleReplyTextChange}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleSendReply();
                            }
                          }}
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={!replyText.trim() || sending}
                        className={styles.sendBtn}
                        aria-label={editingMessage ? 'Simpan perubahan pesan' : 'Kirim pesan'}
                        title={editingMessage ? 'Simpan perubahan' : 'Kirim pesan'}
                      >
                        {editingMessage ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <line x1="22" y1="2" x2="11" y2="13" />
                            <polygon points="22 2 15 22 11 13 2 9 22 2" />
                          </svg>
                        )}
                      </button>
                    </form>
                  ) : (
                    <div className={styles.readOnlyNotice}>
                      Anda hanya memiliki izin melihat percakapan (Read-only).
                    </div>
                  )}
                </div>
              </>
            ) : selectedId ? (
              <>
                <div className={styles.chatHeader}>
                  <div className={styles.chatHeaderLeft}>
                    <button
                      type="button"
                      className={styles.mobileBackBtn}
                      onClick={handleBackToList}
                      aria-label="Kembali ke daftar obrolan"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="19" y1="12" x2="5" y2="12" />
                        <polyline points="12 19 5 12 12 5" />
                      </svg>
                    </button>
                    <div className={styles.chatHeaderIdentityText}>
                      <h2 className={styles.chatHeaderName}>
                        {loadingMessages ? 'Memuat Obrolan...' : 'Percakapan Tidak Ditemukan'}
                      </h2>
                    </div>
                  </div>
                </div>
                <div className={styles.emptyConversationState}>
                  <div className={styles.emptyStateTitle}>
                    {loadingMessages ? 'Memuat riwayat percakapan...' : 'Percakapan Tidak Tersedia'}
                  </div>
                  {!loadingMessages && (
                    <>
                      <div className={styles.emptyStateSubtitle}>
                        Obrolan yang dipilih mungkin sudah dihapus atau gagal dimuat.
                      </div>
                      <button
                        type="button"
                        className={styles.emptyResetBtn}
                        onClick={handleBackToList}
                      >
                        Kembali ke Daftar Obrolan
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className={styles.emptyConversationState}>
                <svg className={styles.emptyStateIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                <div className={styles.emptyStateTitle}>Pilih Obrolan untuk Memulai</div>
                <div className={styles.emptyStateSubtitle}>
                  Pilih salah satu pesan pelanggan di sebelah kiri untuk melihat riwayat dan membalas secara langsung.
                </div>
              </div>
            )}
          </div>

          {/* Kolom Kanan: Detail Customer (Selalu tampil di desktop > 1024px) */}
          {activeConvo && (
            <div className={styles.customerSidebar}>
              <CustomerInfoPanel
                activeConvo={activeConvo}
                onCopyText={handleCopyTextWithToast}
              />
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          TAB 2: KELOLA TEMPLATE PERTANYAAN
          ======================================================== */}
      {activeTab === 'templates' && (
        <ChatTemplatesTab
          templates={templates}
          loadingTemplates={loadingTemplates}
          templatePosFilter={templatePosFilter}
          onChangeFilter={setTemplatePosFilter}
          onOpenAdd={handleOpenAddTemplate}
          onOpenEdit={handleOpenEditTemplate}
          onDelete={handleDeleteTemplate}
          modalOpen={templateModalOpen}
          onCloseModal={() => setTemplateModalOpen(false)}
          editingTemplate={editingTemplate}
          templateForm={templateForm}
          setTemplateForm={setTemplateForm}
          onSaveTemplate={handleSaveTemplate}
          savingTemplate={savingTemplate}
        />
      )}

      {/* ========================================================
          TAB 3: PENGATURAN STATUS OPERASIONAL & JAM KERJA
          ======================================================== */}
      {activeTab === 'settings' && (
        <ChatSettingsTab
          settings={settings}
          setSettings={setSettings}
          savingSettings={savingSettings}
          onSaveSettings={handleSaveSettings}
        />
      )}

      {/* ========================================================
          BOTTOM SHEETS MOBILE (Info Pelanggan, Opsi Pesan, Balasan Cepat)
          ======================================================== */}
      <MobileActionSheet
        open={customerSheetOpen && Boolean(activeConvo)}
        onClose={() => setCustomerSheetOpen(false)}
        title="Profil Pelanggan"
        subtitle={
          activeConvo
            ? activeConvo.isGuest
              ? 'Pengunjung Tanpa Akun'
              : activeConvo.customerEmail || 'Member Terdaftar'
            : null
        }
      >
        <CustomerInfoPanel
          activeConvo={activeConvo}
          onCopyText={handleCopyTextWithToast}
        />
      </MobileActionSheet>

      <MobileActionSheet
        open={Boolean(mobileActionMessage)}
        onClose={() => setMobileActionMessage(null)}
        title="Opsi Pesan"
        subtitle={
          mobileActionMessage && !mobileActionMessage.isDeleted
            ? mobileActionMessage.message
            : 'Pesan yang dihapus'
        }
      >
        {mobileActionMessage && (
          <div className={styles.actionSheetList}>
            {!mobileActionMessage.isDeleted &&
              mobileActionMessage.senderRole === 'ADMIN' && (
                <button
                  type="button"
                  className={styles.actionSheetRowBtn}
                  onClick={() => handleStartEdit(mobileActionMessage)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  <span>Edit Pesan</span>
                </button>
              )}

            {!mobileActionMessage.isDeleted && (
              <button
                type="button"
                className={styles.actionSheetRowBtn}
                onClick={() => handleCopyTextWithToast(mobileActionMessage.message)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>Salin Teks</span>
              </button>
            )}

            <button
              type="button"
              className={styles.actionSheetRowBtn}
              onClick={() => handleEnterSelectMode(mobileActionMessage.id)}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M9 11l3 3L22 4" />
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>
              <span>Pilih Beberapa Pesan</span>
            </button>

            {!mobileActionMessage.isDeleted && (
              <button
                type="button"
                className={`${styles.actionSheetRowBtn} ${styles.actionSheetRowBtnDanger}`}
                onClick={() => handleTriggerSingleDelete(mobileActionMessage.id)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
                <span>Hapus Pesan</span>
              </button>
            )}
          </div>
        )}
      </MobileActionSheet>

      <MobileActionSheet
        open={quickReplySheetOpen}
        onClose={() => setQuickReplySheetOpen(false)}
        title="Balasan Cepat Toko"
        subtitle="Pilih template untuk disisipkan ke kolom balasan"
      >
        <div className={styles.quickReplySheetList}>
          {quickReplies.map((qr) => (
            <button
              key={qr.id}
              type="button"
              className={styles.quickReplySheetItem}
              onClick={() => handleInsertQuickReply(qr.answerText)}
            >
              <span className={styles.quickReplySheetLabel}>{qr.chipLabel}</span>
              <span className={styles.quickReplySheetPreview}>{qr.answerText}</span>
            </button>
          ))}
        </div>
      </MobileActionSheet>
    </div>
  );
}

export default function AdminChatPage() {
  return (
    <Suspense
      fallback={<div className={styles.suspenseFallback}>Memuat live chat...</div>}
    >
      <AdminChatInner />
    </Suspense>
  );
}
