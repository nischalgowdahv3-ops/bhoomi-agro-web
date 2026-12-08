import React, { useEffect, useMemo, useState } from 'react';
import { Edit2, MapPin, Phone, Plus, Search, Trash2, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { createId, type Customer } from '../types/models';
import { ConfirmDialog, EmptyStateCard, ModalSheet, PageHeader } from '../components/ui/CommonUI';

const emptyCustomer = (nextSeq: number) => ({
  customerId: `CUST-${String(nextSeq).padStart(3, '0')}`,
  name: '',
  phoneNumber: '',
  alternatePhone: '',
  address: '',
  village: '',
  taluk: '',
  district: '',
  pinCode: '',
});

export const CustomersScreen: React.FC = () => {
  const { customers, routeParams, saveCustomer, removeCustomer } = useApp();

  const [search, setSearch] = useState(routeParams.initialSearch || '');
  const [villageFilter, setVillageFilter] = useState<string>('All');

  useEffect(() => {
    if (routeParams.initialSearch) {
      setSearch(routeParams.initialSearch);
      setVillageFilter('All');
    }
  }, [routeParams.initialSearch]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyCustomer(1));
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);

  const villages = useMemo(() => {
    const set = new Set<string>();
    customers.forEach((c) => {
      if (c.village.trim()) set.add(c.village.trim());
    });
    return ['All', ...Array.from(set).sort()];
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (villageFilter !== 'All' && c.village.trim() !== villageFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phoneNumber.toLowerCase().includes(q) ||
        c.village.toLowerCase().includes(q) ||
        c.taluk.toLowerCase().includes(q) ||
        c.customerId.toLowerCase().includes(q)
      );
    });
  }, [customers, search, villageFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyCustomer(customers.length + 1));
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      customerId: c.customerId,
      name: c.name,
      phoneNumber: c.phoneNumber,
      alternatePhone: c.alternatePhone,
      address: c.address,
      village: c.village,
      taluk: c.taluk,
      district: c.district,
      pinCode: c.pinCode,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const now = Date.now();
    const record: Customer = {
      id: editing ? editing.id : createId('cust'),
      customerId: form.customerId.trim() || `CUST-${String(customers.length + 1).padStart(3, '0')}`,
      name: form.name.trim(),
      phoneNumber: form.phoneNumber.trim(),
      alternatePhone: form.alternatePhone.trim(),
      address: form.address.trim(),
      village: form.village.trim(),
      taluk: form.taluk.trim(),
      district: form.district.trim(),
      pinCode: form.pinCode.trim(),
      createdAtMillis: editing ? editing.createdAtMillis : now,
      updatedAtMillis: now,
    };
    await saveCustomer(record);
    setModalOpen(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Customers"
        subtitle={`${customers.length} farmers & buyers`}
        rightAction={
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[44px] px-4 rounded-2xl app-primary-bg font-semibold text-sm flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        }
      />

      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 app-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, village, taluk, customer ID..."
            className="w-full min-h-[46px] pl-10 pr-4 rounded-2xl app-surface border app-border text-sm"
          />
        </div>

        {villages.length > 1 && (
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {villages.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVillageFilter(v)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap border ${
                  villageFilter === v ? 'app-primary-bg border-transparent' : 'app-surface app-border'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={<Users className="w-7 h-7" />}
          title={customers.length === 0 ? 'No Customers Yet' : 'No Matching Customers'}
          description={
            customers.length === 0
              ? 'Save your regular farmers with phone, village, taluk, and district for fast billing and spray reminders.'
              : 'Try another search term or village filter.'
          }
          actionLabel={customers.length === 0 ? 'Add First Customer' : undefined}
          onAction={customers.length === 0 ? openAdd : undefined}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {filtered.map((c) => (
            <div key={c.id} className="rounded-[18px] app-surface border app-border p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-mono-num app-text-muted">{c.customerId}</p>
                  <h3 className="text-base font-bold truncate">{c.name}</h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {c.phoneNumber && (
                    <a
                      href={`tel:${c.phoneNumber}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl badge-success flex items-center justify-center"
                      aria-label={`Call ${c.name}`}
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    className="min-h-[40px] min-w-[40px] rounded-xl app-surface-variant flex items-center justify-center"
                    aria-label={`Edit ${c.name}`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(c)}
                    className="min-h-[40px] min-w-[40px] rounded-xl badge-danger flex items-center justify-center"
                    aria-label={`Delete ${c.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="text-xs app-text-muted space-y-1">
                {(c.phoneNumber || c.alternatePhone) && (
                  <p className="font-mono-num">
                    {[c.phoneNumber, c.alternatePhone].filter(Boolean).join(' / ')}
                  </p>
                )}
                {(c.village || c.taluk || c.district || c.pinCode) && (
                  <p className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0 app-primary-text" />
                    <span>{[c.village, c.taluk, c.district, c.pinCode].filter(Boolean).join(', ')}</span>
                  </p>
                )}
                {c.address && <p>{c.address}</p>}
              </div>
            </div>
          ))}
        </div>
      )}

      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Add Customer'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Customer ID</label>
              <input
                type="text"
                value={form.customerId}
                onChange={(e) => setForm({ ...form, customerId: e.target.value })}
                className="w-full min-h-[46px] px-3 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold app-text-muted mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Farmer / Buyer name"
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Phone Number</label>
              <input
                type="tel"
                value={form.phoneNumber}
                onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                placeholder="10-digit mobile"
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Alternate Phone</label>
              <input
                type="tel"
                value={form.alternatePhone}
                onChange={(e) => setForm({ ...form, alternatePhone: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Village</label>
              <input
                type="text"
                value={form.village}
                onChange={(e) => setForm({ ...form, village: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">Taluk</label>
              <input
                type="text"
                value={form.taluk}
                onChange={(e) => setForm({ ...form, taluk: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">District</label>
              <input
                type="text"
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold app-text-muted mb-1">PIN Code</label>
              <input
                type="text"
                value={form.pinCode}
                onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl app-surface-variant border app-border text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold app-text-muted mb-1">Address / Landmark</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full p-3 rounded-xl app-surface-variant border app-border text-sm"
            />
          </div>

          <button type="submit" className="w-full min-h-[50px] rounded-2xl app-primary-bg font-bold text-sm">
            {editing ? 'Update Customer' : 'Save Customer'}
          </button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Customer"
        message={`Remove "${deleteTarget?.name}" from your customer directory?`}
        onConfirm={async () => {
          if (deleteTarget) await removeCustomer(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
