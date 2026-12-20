'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  OperatorData,
  loadCustomTariffs,
  saveCustomTariffs,
  clearCustomTariffs,
  mergeOperatorsWithOverrides,
} from '@/lib/tariffsStorage';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function cloneOperators(list: OperatorData[]): OperatorData[] {
  return list.map((op) => ({
    ...op,
    plans: op.plans.map((p) => ({ ...p })),
  }));
}

export default function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [defaults, setDefaults] = useState<OperatorData[]>([]);
  const [original, setOriginal] = useState<OperatorData[]>([]);
  const [draft, setDraft] = useState<OperatorData[]>([]);
  const [hasCustomSaved, setHasCustomSaved] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setLoading(true);
    setError('');
    setSuccess('');

    fetch('/api/operators/tariffs', { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erreur de chargement');
        return data as OperatorData[];
      })
      .then((serverDefaults) => {
        if (cancelled) return;
        const stored = loadCustomTariffs();
        const merged = mergeOperatorsWithOverrides(serverDefaults, stored);
        setDefaults(cloneOperators(serverDefaults));
        setOriginal(cloneOperators(merged));
        setDraft(cloneOperators(merged));
        setHasCustomSaved(Boolean(stored && stored.length > 0));
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || 'Impossible de charger les tarifs.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  const modifiedPlanIds = useMemo(() => {
    const ids = new Set<string>();
    const origByOp = new Map(original.map((o) => [o.operator_id, o]));
    for (const op of draft) {
      const origOp = origByOp.get(op.operator_id);
      if (!origOp) continue;
      const origByPlan = new Map(origOp.plans.map((p) => [p.id, p]));
      for (const plan of op.plans) {
        const origPlan = origByPlan.get(plan.id);
        if (!origPlan) continue;
        if (
          plan.price_per_kwh_eur !== origPlan.price_per_kwh_eur ||
          plan.subscription_cost_eur !== origPlan.subscription_cost_eur ||
          plan.minute_fee_eur !== origPlan.minute_fee_eur
        ) {
          ids.add(plan.id);
        }
      }
    }
    return ids;
  }, [original, draft]);

  const filteredOperators = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return draft;
    return draft.filter(
      (op) =>
        op.operator_name.toLowerCase().includes(q) ||
        op.plans.some((p) => p.name.toLowerCase().includes(q))
    );
  }, [draft, search]);

  if (!isOpen || typeof document === 'undefined') return null;

  const updatePlanField = (
    operatorId: string,
    planId: string,
    field: 'price_per_kwh_eur' | 'subscription_cost_eur' | 'minute_fee_eur',
    rawValue: string
  ) => {
    setSuccess('');
    setError('');
    const parsed = rawValue === '' ? NaN : Number(rawValue);
    setDraft((prev) =>
      prev.map((op) => {
        if (op.operator_id !== operatorId) return op;
        return {
          ...op,
          plans: op.plans.map((plan) => {
            if (plan.id !== planId) return plan;
            return {
              ...plan,
              [field]: parsed,
            };
          }),
        };
      })
    );
  };

  const handleReset = () => {
    setDraft(cloneOperators(original));
    setError('');
    setSuccess('');
  };

  const handleSave = async () => {
    setError('');
    setSuccess('');

    // Client-side validation before sending
    for (const op of draft) {
      for (const plan of op.plans) {
        if (
          !Number.isFinite(plan.price_per_kwh_eur) ||
          plan.price_per_kwh_eur < 0 ||
          (plan.requires_subscription &&
            (!Number.isFinite(plan.subscription_cost_eur) ||
              plan.subscription_cost_eur < 0)) ||
          !Number.isFinite(plan.minute_fee_eur) ||
          plan.minute_fee_eur < 0
        ) {
          setError(
            `Veuillez saisir des valeurs numériques positives valides pour « ${plan.name} » (${op.operator_name}).`
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      saveCustomTariffs(draft);
      setOriginal(cloneOperators(draft));
      setHasCustomSaved(true);
      setSuccess(
        'Tarifs enregistrés dans votre navigateur ! Relancez le calcul d’un itinéraire pour appliquer vos nouveaux prix.'
      );
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la sauvegarde locale des tarifs.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    clearCustomTariffs();
    setOriginal(cloneOperators(defaults));
    setDraft(cloneOperators(defaults));
    setHasCustomSaved(false);
    setError('');
    setSuccess('Tarifs par défaut rétablis.');
  };

  const modifiedCount = modifiedPlanIds.size;

  return createPortal(
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings-modal">
        {/* Header */}
        <div className="settings-modal-header">
          <div>
            <h2 id="settings-modal-title" style={{ marginBottom: '0.25rem', fontSize: '1.5rem' }}>
              Réglages — Tarifs des opérateurs
            </h2>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              Personnalisez les prix au kWh et abonnements mensuels. Vos modifications sont enregistrées localement dans votre navigateur.
            </p>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Fermer les réglages"
            title="Fermer"
          >
            ✕
          </button>
        </div>

        {/* Search & Info bar */}
        <div className="settings-toolbar">
          <div style={{ flex: '1 1 260px', maxWidth: '380px' }}>
            <input
              type="text"
              placeholder="Rechercher un opérateur ou une offre..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            {filteredOperators.length} opérateur{filteredOperators.length > 1 ? 's' : ''} affiché
            {filteredOperators.length > 1 ? 's' : ''} · Les frais à la minute sont enregistrés à titre informatif.
          </div>
        </div>

        {/* Content */}
        <div className="settings-modal-body">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
              Chargement des tarifs...
            </div>
          ) : filteredOperators.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
              Aucun opérateur ne correspond à « {search} ».
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {filteredOperators.map((op) => {
                const opHasChanges = op.plans.some((p) => modifiedPlanIds.has(p.id));
                return (
                  <section
                    key={op.operator_id}
                    className={`settings-operator-card${opHasChanges ? ' is-modified' : ''}`}
                  >
                    <div className="settings-operator-head">
                      <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{op.operator_name}</h3>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {op.plans.length} offre{op.plans.length > 1 ? 's' : ''}
                        {opHasChanges ? ' · Modifié' : ''}
                      </span>
                    </div>

                    <div className="settings-table-wrap">
                      <table className="settings-table">
                        <thead>
                          <tr>
                            <th>Offre</th>
                            <th style={{ width: '140px' }}>Prix / kWh (€)</th>
                            <th style={{ width: '155px' }}>Abonnement (€/mois)</th>
                            <th style={{ width: '135px' }}>Frais / min (€)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {op.plans.map((plan) => {
                            const isModified = modifiedPlanIds.has(plan.id);
                            return (
                              <tr key={plan.id} className={isModified ? 'row-modified' : ''}>
                                <td>
                                  <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                                    {plan.name}
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                                    <span
                                      className={`plan-badge ${
                                        plan.requires_subscription ? 'badge-sub' : 'badge-free'
                                      }`}
                                    >
                                      {plan.requires_subscription ? 'Abonnement' : 'Sans abonnement'}
                                    </span>
                                    {isModified && <span className="plan-badge badge-edited">Modifié</span>}
                                  </div>
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    step="0.001"
                                    min="0"
                                    value={Number.isNaN(plan.price_per_kwh_eur) ? '' : plan.price_per_kwh_eur}
                                    onChange={(e) =>
                                      updatePlanField(
                                        op.operator_id,
                                        plan.id,
                                        'price_per_kwh_eur',
                                        e.target.value
                                      )
                                    }
                                    aria-label={`Prix par kWh pour ${plan.name}`}
                                    className="settings-num-input"
                                  />
                                </td>
                                <td>
                                  {plan.requires_subscription ? (
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={
                                        Number.isNaN(plan.subscription_cost_eur)
                                          ? ''
                                          : plan.subscription_cost_eur
                                      }
                                      onChange={(e) =>
                                        updatePlanField(
                                          op.operator_id,
                                          plan.id,
                                          'subscription_cost_eur',
                                          e.target.value
                                        )
                                      }
                                      aria-label={`Abonnement mensuel pour ${plan.name}`}
                                      className="settings-num-input"
                                    />
                                  ) : (
                                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                      0,00 €
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={Number.isNaN(plan.minute_fee_eur) ? '' : plan.minute_fee_eur}
                                    onChange={(e) =>
                                      updatePlanField(
                                        op.operator_id,
                                        plan.id,
                                        'minute_fee_eur',
                                        e.target.value
                                      )
                                    }
                                    aria-label={`Frais par minute pour ${plan.name}`}
                                    className="settings-num-input"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="settings-modal-footer">
          <div style={{ flex: 1, minWidth: '200px' }}>
            {error && (
              <div style={{ color: 'var(--danger)', fontSize: '0.9rem', fontWeight: 500 }}>
                {error}
              </div>
            )}
            {!error && success && (
              <div style={{ color: 'var(--success)', fontSize: '0.9rem', fontWeight: 500 }}>
                {success}
              </div>
            )}
            {!error && !success && (
              <div style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                {modifiedCount > 0
                  ? `${modifiedCount} offre${modifiedCount > 1 ? 's' : ''} modifiée${
                      modifiedCount > 1 ? 's' : ''
                    } (non enregistrée${modifiedCount > 1 ? 's' : ''})`
                  : 'Aucune modification en attente'}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {hasCustomSaved && (
              <button
                type="button"
                className="btn-secondary"
                onClick={handleResetDefaults}
                disabled={saving || loading}
              >
                Tarifs par défaut
              </button>
            )}
            <button
              type="button"
              className="btn-secondary"
              onClick={handleReset}
              disabled={modifiedCount === 0 || saving}
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={modifiedCount === 0 || saving || loading}
              style={{ opacity: modifiedCount === 0 || saving || loading ? 0.6 : 1 }}
            >
              {saving ? 'Enregistrement...' : 'Enregistrer les tarifs'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
