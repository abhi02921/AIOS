"use client";

import type { Condition, JsonSchema, JsonValue } from "@aios/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

const OPS = [
  { value: "eq", label: "equals" },
  { value: "ne", label: "not equals" },
  { value: "gt", label: "greater than" },
  { value: "gte", label: "≥" },
  { value: "lt", label: "less than" },
  { value: "lte", label: "≤" },
  { value: "contains", label: "contains" },
  { value: "exists", label: "exists" },
  { value: "in", label: "in list" },
] as const;

function isLeaf(c: Condition): c is Extract<Condition, { field: string }> {
  return "field" in c;
}

function LeafEditor({
  condition,
  onChange,
}: {
  condition: Extract<Condition, { field: string }>;
  onChange: (c: Condition) => void;
}) {
  return (
    <div className="grid gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
      <div>
        <Label htmlFor="cond-field">Field path</Label>
        <Input
          id="cond-field"
          value={condition.field}
          onChange={(e) => onChange({ ...condition, field: e.target.value })}
          placeholder="nodes.n_qa.passed"
        />
      </div>
      <div>
        <Label htmlFor="cond-op">Operator</Label>
        <Select
          id="cond-op"
          value={condition.op}
          onChange={(e) =>
            onChange({
              ...condition,
              op: e.target.value as typeof condition.op,
            })
          }
        >
          {OPS.map((op) => (
            <option key={op.value} value={op.value}>
              {op.label}
            </option>
          ))}
        </Select>
      </div>
      {condition.op !== "exists" ? (
        <div>
          <Label htmlFor="cond-value">Value (JSON)</Label>
          <JsonDraftInput
            id="cond-value"
            value={condition.value}
            onValueChange={(nextValue) =>
              onChange({
                ...condition,
                value: nextValue as JsonValue,
              })
            }
            placeholder="true"
            multiline={false}
          />
        </div>
      ) : null}
    </div>
  );
}

export function ConditionBuilder({
  value,
  onChange,
}: {
  value: Condition;
  onChange: (c: Condition) => void;
}) {
  const setMode = useCallback(
    (mode: "leaf" | "all" | "any") => {
      if (mode === "leaf") {
        onChange({ field: "nodes.example", op: "eq", value: true });
      } else if (mode === "all") {
        onChange({ all: [{ field: "nodes.example", op: "eq", value: true }] });
      } else {
        onChange({ any: [{ field: "nodes.example", op: "eq", value: true }] });
      }
    },
    [onChange],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={isLeaf(value) ? "default" : "secondary"}
          onClick={() => setMode("leaf")}
        >
          Leaf
        </Button>
        <Button
          type="button"
          size="sm"
          variant={"all" in value ? "default" : "secondary"}
          onClick={() => setMode("all")}
        >
          All (AND)
        </Button>
        <Button
          type="button"
          size="sm"
          variant={"any" in value ? "default" : "secondary"}
          onClick={() => setMode("any")}
        >
          Any (OR)
        </Button>
      </div>

      {isLeaf(value) ? (
        <LeafEditor condition={value} onChange={onChange} />
      ) : "all" in value ? (
        <CompositeEditor
          label="All conditions must match"
          items={value.all}
          onChange={(all) => onChange({ all })}
        />
      ) : (
        <CompositeEditor
          label="Any condition may match"
          items={value.any}
          onChange={(any) => onChange({ any })}
        />
      )}
    </div>
  );
}

function CompositeEditor({
  label,
  items,
  onChange,
}: {
  label: string;
  items: Condition[];
  onChange: (items: Condition[]) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      {items.map((item, index) => (
        <div key={index} className="relative">
          <ConditionBuilder
            value={item}
            onChange={(next) => {
              const copy = [...items];
              copy[index] = next;
              onChange(copy);
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="mt-1 text-rose-600"
            onClick={() => onChange(items.filter((_, i) => i !== index))}
          >
            Remove
          </Button>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() =>
          onChange([
            ...items,
            { field: "nodes.example", op: "eq", value: true },
          ])
        }
      >
        Add condition
      </Button>
    </div>
  );
}

function schemaFieldType(schema: JsonSchema): string {
  const type = schema.type;
  if (typeof type === "string") return type;
  if (Array.isArray(type)) return type[0] ?? "string";
  return "string";
}

export function SchemaForm({
  schema,
  value,
  onChange,
  prefix = "",
}: {
  schema: JsonSchema;
  value: Record<string, unknown>;
  onChange: (v: Record<string, unknown>) => void;
  prefix?: string;
}) {
  const properties = useMemo(
    () => (schema.properties as Record<string, JsonSchema> | undefined) ?? {},
    [schema.properties],
  );
  const required = useMemo(
    () =>
      new Set(
        Array.isArray(schema.required) ? (schema.required as string[]) : [],
      ),
    [schema.required],
  );

  useEffect(() => {
    const next = { ...value };
    let changed = false;
    for (const [key, fieldSchema] of Object.entries(properties)) {
      if (next[key] !== undefined) continue;
      if (fieldSchema.default !== undefined) {
        next[key] = fieldSchema.default;
        changed = true;
      } else if (
        required.has(key) &&
        schemaFieldType(fieldSchema) === "boolean"
      ) {
        next[key] = false;
        changed = true;
      }
    }
    if (changed) onChange(next);
  }, [onChange, properties, required, value]);

  const update = (key: string, fieldValue: unknown) => {
    if (fieldValue === undefined) {
      const next = { ...value };
      delete next[key];
      onChange(next);
      return;
    }
    onChange({ ...value, [key]: fieldValue });
  };

  return (
    <div className="space-y-4">
      {Object.entries(properties).map(([key, fieldSchema]) => {
        const fieldId = `${prefix}${key}`;
        const fieldType = schemaFieldType(fieldSchema);
        const current = value[key];
        const title =
          (typeof fieldSchema.title === "string" && fieldSchema.title) || key;
        const description =
          typeof fieldSchema.description === "string"
            ? fieldSchema.description
            : null;

        if (fieldType === "boolean") {
          return (
            <div key={key} className="flex items-center gap-2">
              <input
                id={fieldId}
                type="checkbox"
                checked={Boolean(current)}
                onChange={(e) => update(key, e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300"
              />
              <Label htmlFor={fieldId}>
                {title}
                {required.has(key) ? " *" : ""}
              </Label>
            </div>
          );
        }

        if (fieldType === "number" || fieldType === "integer") {
          return (
            <div key={key}>
              <Label htmlFor={fieldId}>
                {title}
                {required.has(key) ? " *" : ""}
              </Label>
              <Input
                id={fieldId}
                type="number"
                required={required.has(key)}
                min={
                  typeof fieldSchema.minimum === "number"
                    ? fieldSchema.minimum
                    : undefined
                }
                max={
                  typeof fieldSchema.maximum === "number"
                    ? fieldSchema.maximum
                    : undefined
                }
                step={fieldType === "integer" ? 1 : "any"}
                value={current !== undefined ? String(current) : ""}
                onChange={(e) =>
                  update(
                    key,
                    e.target.value === "" ? undefined : Number(e.target.value),
                  )
                }
              />
            </div>
          );
        }

        if (
          fieldType === "object" &&
          fieldSchema.properties &&
          typeof fieldSchema.properties === "object"
        ) {
          return (
            <fieldset
              key={key}
              className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700"
            >
              <legend className="px-1 text-sm font-medium">{title}</legend>
              <SchemaForm
                schema={fieldSchema}
                value={(current as Record<string, unknown>) ?? {}}
                onChange={(nested) => update(key, nested)}
                prefix={`${fieldId}.`}
              />
            </fieldset>
          );
        }

        if (
          fieldType === "array" ||
          fieldType === "object" ||
          fieldSchema.type === undefined
        ) {
          return (
            <div key={key}>
              <Label htmlFor={fieldId}>
                {title}
                {required.has(key) ? " *" : ""}
              </Label>
              <JsonDraftInput
                id={fieldId}
                value={current}
                onValueChange={(nextValue) => update(key, nextValue)}
                required={required.has(key)}
                placeholder={fieldType === "array" ? "[]" : "{} or JSON value"}
              />
              {description ? (
                <p className="mt-1 text-xs text-zinc-500">{description}</p>
              ) : null}
            </div>
          );
        }

        const isLong =
          fieldType === "string" &&
          (key.includes("prompt") ||
            key.includes("description") ||
            key.includes("instructions"));

        return (
          <div key={key}>
            <Label htmlFor={fieldId}>
              {title}
              {required.has(key) ? " *" : ""}
            </Label>
            {Array.isArray(fieldSchema.enum) ? (
              <Select
                id={fieldId}
                required={required.has(key)}
                value={current === undefined ? "" : JSON.stringify(current)}
                onChange={(event) =>
                  update(
                    key,
                    event.target.value
                      ? JSON.parse(event.target.value)
                      : undefined,
                  )
                }
              >
                <option value="">Select…</option>
                {fieldSchema.enum.map((option) => (
                  <option
                    key={JSON.stringify(option)}
                    value={JSON.stringify(option)}
                  >
                    {String(option)}
                  </option>
                ))}
              </Select>
            ) : isLong ? (
              <Textarea
                id={fieldId}
                required={required.has(key)}
                minLength={
                  typeof fieldSchema.minLength === "number"
                    ? fieldSchema.minLength
                    : undefined
                }
                maxLength={
                  typeof fieldSchema.maxLength === "number"
                    ? fieldSchema.maxLength
                    : undefined
                }
                value={typeof current === "string" ? current : ""}
                onChange={(e) => update(key, e.target.value)}
                rows={4}
              />
            ) : (
              <Input
                id={fieldId}
                required={required.has(key)}
                minLength={
                  typeof fieldSchema.minLength === "number"
                    ? fieldSchema.minLength
                    : undefined
                }
                maxLength={
                  typeof fieldSchema.maxLength === "number"
                    ? fieldSchema.maxLength
                    : undefined
                }
                pattern={
                  typeof fieldSchema.pattern === "string"
                    ? fieldSchema.pattern
                    : undefined
                }
                value={typeof current === "string" ? current : ""}
                onChange={(e) => update(key, e.target.value)}
              />
            )}
            {description ? (
              <p className="mt-1 text-xs text-zinc-500">{description}</p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function JsonDraftInput({
  id,
  value,
  onValueChange,
  placeholder,
  required,
  multiline = true,
}: {
  id: string;
  value: unknown;
  onValueChange: (value: unknown) => void;
  placeholder?: string;
  required?: boolean;
  multiline?: boolean;
}) {
  const serialized = value === undefined ? "" : JSON.stringify(value, null, 2);
  const [draft, setDraft] = useState(serialized);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setDraft(serialized);
    }
  }, [serialized]);

  const handleChange = (
    nextDraft: string,
    element: HTMLInputElement | HTMLTextAreaElement,
  ) => {
    setDraft(nextDraft);
    if (!nextDraft.trim()) {
      element.setCustomValidity(required ? "A JSON value is required." : "");
      if (!required) onValueChange(undefined);
      return;
    }
    try {
      const parsed = JSON.parse(nextDraft) as unknown;
      element.setCustomValidity("");
      onValueChange(parsed);
    } catch {
      element.setCustomValidity("Enter valid JSON.");
    }
  };

  if (!multiline) {
    return (
      <Input
        ref={(element) => {
          inputRef.current = element;
        }}
        id={id}
        value={draft}
        required={required}
        placeholder={placeholder}
        onChange={(event) => handleChange(event.target.value, event.target)}
        onBlur={(event) => event.target.reportValidity()}
      />
    );
  }

  return (
    <Textarea
      ref={(element) => {
        inputRef.current = element;
      }}
      id={id}
      className="font-mono text-xs"
      rows={4}
      value={draft}
      required={required}
      placeholder={placeholder}
      onChange={(event) => handleChange(event.target.value, event.target)}
      onBlur={(event) => event.target.reportValidity()}
    />
  );
}
