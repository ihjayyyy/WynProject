import React, { useEffect, useState, useContext, useMemo, useRef } from "react";
import { createPortal } from 'react-dom';
import { FiX } from "react-icons/fi";
import modalstyle from "./itemmodal.module.scss"
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as Yup from "yup";
import Button from '../ui/Button/Button';
import { FiTrash2 } from 'react-icons/fi';

import Input from '../ui/Input/Input';
import Select from '../ui/Select/Select';
import inputStyles from '../ui/Input/Input.module.scss';
import { useConfirmModal } from "@/app/contextProviders/confirmModalContext";

const ItemModal = ({
  headerLabel,
  mode = "new",
  itemIndex = -1,
  isOpen,
  onClose,
  fields,
  onItemRemove,
  closeOnOutsideClick = false,
  confirmOnClose = false,
  // When true, the delete/trash button in the footer is hidden even in
  // "edit" mode. Used for flows like Material Received where removing a
  // line item from the modal doesn't make sense.
  hideDeleteButton = false,
  // Label for the primary action button. Defaults to "Save"; callers like
  // Material Received pass "Receive" to better reflect the action taken.
  saveButtonLabel = "Save",
}) => {

  const confirmModal = useConfirmModal();

  const handleShowConfirm = (itemindex) => {
    const title = "Remove item";
    const message = "Are you sure you want to remove this item?";
    const confirmText = "Remove";
    const variant = "danger";
    const action = () => () => handleRemove(itemindex);
    confirmModal.show(title, message, confirmText, variant, action);
  }

  const [itemFields, setFields] = useState([]);
  // Name of the numeric field currently being edited, and the raw text the
  // user has typed into it. While a field is focused we render the raw text
  // (never a reformatted value) so the caret doesn't jump to the end.
  const [focusedNumberField, setFocusedNumberField] = useState(null);
  const [rawInput, setRawInput] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const hasHydratedOnOpenRef = useRef(false);

  // Reset dirty flag each time the modal opens
  useEffect(() => {
    if (isOpen) setIsDirty(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      hasHydratedOnOpenRef.current = false;
      setFocusedNumberField(null);
      setRawInput('');
    }
  }, [isOpen]);

  // Sync itemFields from props. Refresh when fields change or modal opens so
  // reopening the modal always resets the inputs even if the props stringify
  // identically to the previous values.
  const prevFieldsRef = useRef(null);
  useEffect(() => {
    const next = JSON.stringify((fields || []).map(f => ({ name: f.name, value: f.value, optionsLen: (f.options || []).length })));
    // If nothing changed and modal is closed, skip update. If modal is opening
    // (isOpen true), always refresh to ensure form inputs reflect prop values.
    if (prevFieldsRef.current === next && !isOpen) return;
    prevFieldsRef.current = next;
    setFields([...fields]);
  }, [fields, isOpen]);

  // Build schema from the latest field config so dynamic validators stay in sync.
  const schema = useMemo(() => {
    const shape = {};
    itemFields.forEach(field => {
      const validator = field.validator;
      if (validator && field.type === 'number') {
        shape[field.name] = validator.transform((currentValue, originalValue) => {
          if (originalValue === '' || originalValue === null || originalValue === undefined) return undefined;
          if (typeof originalValue === 'number' && Number.isNaN(originalValue)) return undefined;
          return currentValue;
        });
      } else if (validator && field.type === 'select') {
        shape[field.name] = validator.transform((currentValue, originalValue) => {
          if (originalValue === '__loading__') return '';
          return currentValue;
        });
      } else {
        shape[field.name] = validator;
      }
    });
    return Yup.object().shape(shape);
  }, [itemFields]);

  const {
    register,
    reset,
    formState: { errors },
  } = useForm({
    mode: "onBlur",
    resolver: yupResolver(schema),
  });

  // Validate against schema; guarded by a ref so we only run when values truly change
  const [isValid, setIsValid] = useState(false);
  useEffect(() => {
    schema
      .validate(
        itemFields.reduce((acc, field) => ({ ...acc, [field.name]: field.value }), {}),
        { abortEarly: false }
      )
      .then(() => setIsValid(true))
      .catch(() => setIsValid(false));
  }, [itemFields, schema]);

  const handleClose = () => {
    if (confirmOnClose && isDirty) {
      confirmModal.show(
        'Discard changes',
        'Are you sure you want to close? All unsaved changes will be lost.',
        'Discard',
        'danger',
        () => () => { reset(); setIsDirty(false); onClose(null); }
      );
      return;
    }
    reset();
    onClose(null);
  };

  const handleBackdropClick = () => {
    if (closeOnOutsideClick) {
      handleClose();
    }
  };

  const handleSave = () => {
    const itemData = itemFields.reduce((item, data) => {
      item[data.name] = data.value;
      return item;
    }, {});
    onClose(itemData, itemIndex);
    reset();
  };

  const handleRemove = (itemIndex) => {
    onItemRemove(itemIndex);
    onClose();
    reset();
  };

  const handleChange = (e, item) => {
    setIsDirty(true);
    const val = e.target.type === "checkbox"
      ? e.target.checked
      : e.target.type === "number"
        ? (e.target.value === '' ? '' : Number(e.target.value))
        : e.target.value;
    const nextFields = (itemFields || []).map((field) => (
      field.name === item.name ? { ...field, value: val } : field
    ));
    setFields(nextFields);
    item.onChange && item.onChange(e.target, updateField, nextFields, val);
  };

  const updateField = (fieldNameToUpdate, value) => {
    setFields((prevFields) => {
      const fieldcopy = [...prevFields];
      const i = fieldcopy.find(x => x.name === fieldNameToUpdate);
      if (!i) return prevFields;
      i.value = value;
      return fieldcopy;
    });
  };

  // Hydrate dependent fields when editing existing rows.
  // This allows fields like rack select (dependent on material) to load options
  // and resolve the initial selected value on modal open.
  useEffect(() => {
    if (!isOpen || hasHydratedOnOpenRef.current) return;

    const fieldsToHydrate = (itemFields || []).filter(
      (field) =>
        Boolean(field?.hydrateOnOpen) &&
        typeof field?.onChange === 'function' &&
        field?.value !== '' &&
        field?.value !== null &&
        typeof field?.value !== 'undefined'
    );

    if (fieldsToHydrate.length === 0) return;

    hasHydratedOnOpenRef.current = true;

    fieldsToHydrate.forEach((field) => {
      const syntheticTarget = {
        value: field.value,
        type: field.type === 'number' ? 'number' : 'select-one',
      };

      Promise.resolve(field.onChange(syntheticTarget, updateField, itemFields, field.value)).catch(() => {
        // Keep modal stable even if hydration calls fail.
      });
    });
  }, [isOpen, itemFields]);

  // Value shown in a number/currency input.
  // - Focused: exactly what the user typed (no reformatting, so the caret stays put).
  // - Not focused: formatted to `decimalPlaces` if configured, else the raw value.
  const getNumberDisplayValue = (item) => {
    if (focusedNumberField === item.name) return rawInput;
    if (item.decimalPlaces != null) {
      return Number(item.value || 0).toLocaleString('en-US', {
        useGrouping: false,
        minimumFractionDigits: item.decimalPlaces,
        maximumFractionDigits: item.decimalPlaces,
      });
    }
    return item.value ?? 0;
  };

  const renderNumberInput = (item) => {
    const reg = register(item.name);
    // Whole numbers only when the field asks for it (integer: true or step: 1).
    const integerOnly = Boolean(item.integer) || item.step === 1;
    return (
      <Input
        label={item.label}
        name={reg.name}
        ref={reg.ref}
        readOnly={item.readonly}
        type="text"
        inputMode={integerOnly ? 'numeric' : 'decimal'}
        autoComplete="off"
        placeholder="Enter value"
        value={getNumberDisplayValue(item)}
        onFocus={() => {
          setFocusedNumberField(item.name);
          // Start from the plain number; empty when zero so typing replaces it.
          setRawInput(
            item.value === 0 || item.value === '' || item.value == null
              ? ''
              : String(item.value)
          );
        }}
        onBlur={(e) => {
          setFocusedNumberField(null);
          reg.onBlur(e);
        }}
        onChange={(e) => {
          const text = e.target.value;
          // Ignore anything that isn't a (partial) number, e.g. letters.
          const allowed = integerOnly ? /^-?\d*$/ : /^-?\d*\.?\d*$/;
          if (!allowed.test(text)) return;
          setRawInput(text);
          // "", "-", "." are valid while typing but not numbers yet.
          const isNumeric = text !== '' && !Number.isNaN(Number(text));
          handleChange(
            { target: { type: 'number', name: item.name, value: isNumeric ? text : '' } },
            item
          );
        }}
      />
    );
  };

  // Fields flagged `info: true` are rendered as a read-only summary block
  // at the top of the modal (e.g. material code/name for Material Received)
  // instead of as an editable input further down.
  const infoFields = (itemFields || []).filter((field) => field.info && !field.hidden);

  const content = (
    <div className={modalstyle.itemModal} onClick={handleBackdropClick}>
      <div className={modalstyle.modalcontainer} onClick={(e) => e.stopPropagation()}>
        <div className={modalstyle.modalHeader}>
          <h3 className={modalstyle.title}>{headerLabel}</h3>
          <button className={modalstyle.buttonCloseContainer} type="button" onClick={handleClose} aria-label="Close modal">
            <FiX />
          </button>
        </div>
        <div className={modalstyle.modalBody}>
          {infoFields.length > 0 && (
            <div
              className={modalstyle.infoContainer}
              style={{
                marginBottom: 16,
                paddingBottom: 12,
                borderBottom: '1px solid #eee',
              }}
            >
              {infoFields.map((f) => (
                <div key={f.name} style={{ fontSize: '0.95rem', marginBottom: 4 }}>
                  <strong>{f.label}:</strong> {f.value ?? ''}
                </div>
              ))}
            </div>
          )}
          {itemFields.map((item) => (
            item.hidden || item.info ? null : (
              <div key={item.name} className={modalstyle.fieldContainer}>
                {item.type === "currency" || item.type === "number" ? (
                  renderNumberInput(item)
                ) : item.type === "select" ? (
                  <div className={inputStyles.field}>
                    <label>{item.label}</label>
                    <Select
                      id={item.name}
                      value={item.value !== "undefined" ? item.value : ""}
                      onChange={(e) => { handleChange(e, item) }}
                      searchable={item.searchable || false}
                      options={[
                        { value: '', label: `Select ${item.label}` },
                        ...((item.options || []).map((opt) => ({
                          value: opt.value,
                          label: opt.label || opt.name || String(opt.value),
                        }))),
                      ]}
                    />
                  </div>
                ) : item.type === "checkbox" ? (
                  <Input
                    label={item.label}
                    {...register(item.name)}
                    type="checkbox"
                    checked={Boolean(item.value)}
                    onChange={(e) => { handleChange(e, item) }}
                  />
                ) : (
                  <Input
                    label={item.label}
                    {...register(item.name)}
                    type={item.type}
                    readOnly={item.readonly}
                    value={item.value ?? ""}
                    onChange={(e) => { handleChange(e, item) }}
                  />
                )}
                {errors[item.name] && (
                  <p style={{ color: "red" }} className={modalstyle.error}>
                    {errors[item.name].message}
                  </p>
                )}
                {item.description && (() => {
                  const values = itemFields.reduce((acc, f) => ({ ...acc, [f.name]: f.value }), {});
                  const desc = typeof item.description === 'function' ? item.description(values) : item.description;
                  return desc ? <p style={{ fontSize: '0.8rem', color: '#666', marginTop: '4px' }}>{desc}</p> : null;
                })()}
              </div>
            )
          ))}
        </div>

        <div className={modalstyle.actionContainer}>
          <button
            className={isValid ? modalstyle.saveButton : modalstyle.saveDisabledButton}
            type="button"
            onClick={handleSave}
            disabled={!isValid}
          >
            {saveButtonLabel}
          </button>
          {mode !== "new" && !hideDeleteButton && (
            <Button size="lg" variant="danger" icon={<FiTrash2 />} title="Delete" onClick={() => { handleShowConfirm(itemIndex); }} />
          )}
        </div>
      </div>
    </div>
  );

  if (!isOpen) return null;
  return createPortal(content, document.body);
};

export default ItemModal;