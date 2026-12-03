"use client";

import { useActionState, useState } from "react";
import { Combobox } from "@/components/combobox";
import { FormButtons, FormFields, SelectField, TextField } from "@/components/form-fields";
import { today } from "@/lib/finance";
import { saveQandA } from "./actions";

type Options = [number, string][];

export function QandAForm(props: {
  id?: number | null;
  defaults?: Record<string, unknown>;
  again?: boolean;
  enrollments: Options;
  subjects: { id: number; name: string; departmentId: number | null }[];
  /** Department id → its teachers. */
  teachersByDepartment: Record<number, Options>;
}) {
  const [state, action, pending] = useActionState(saveQandA.bind(null, props.id ?? null), {});
  const [subjectId, setSubjectId] = useState(String(props.defaults?.subjectId ?? ""));
  const s = props.subjects.find((x) => String(x.id) === subjectId);
  const teachers = s?.departmentId ? (props.teachersByDepartment[s.departmentId] ?? []) : [];
  return (
    <form action={action} className="flex max-w-lg flex-col gap-4">
      <FormFields state={state} defaults={props.defaults ?? { qAndADate: today() }}>
        <Combobox
          name="enrollmentId"
          label="Aluno"
          options={props.enrollments}
          placeholder="Buscar aluno pelo nome…"
          autoFocus={props.again}
        />
        <SelectField
          name="subjectId"
          label="Disciplina"
          options={props.subjects.map((x) => [x.id, x.name] as const)}
          value={subjectId}
          onChange={setSubjectId}
        />
        <SelectField
          key={subjectId}
          name="teacherId"
          label="Professor"
          options={teachers}
          disabled={!teachers.length}
          help={
            !s
              ? "Selecione a disciplina para ver os professores."
              : !teachers.length
                ? `A disciplina ${s.name} não tem professores no departamento.`
                : "Professores do departamento da disciplina."
          }
        />
        <TextField name="qAndADate" label="Data do plantão" type="date" />
      </FormFields>
      <FormButtons
        pending={pending}
        cancelHref="/q-and-a"
        label={props.id ? "Salvar alterações" : "Registrar plantão"}
        another={props.id ? undefined : "Registrar e começar outro"}
      />
    </form>
  );
}
