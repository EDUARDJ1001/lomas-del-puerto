-- Promesas de venta (privado): vendedores y los datos de cada contrato, para generar el Word y el PDF desde /admin.
-- Se usa desde /admin → Documentos. Solo los administradores pueden leer o cambiar estas tablas.
-- Ya va incluido al final de schema.sql; este archivo sirve para agregarlo a una base ya creada (después de contabilidad.sql).
-- Se puede volver a ejecutar.

-- Quienes venden y firman como VENDEDOR / VENDEDORA. Se agregan desde /admin → Vendedores.
create table if not exists public.vendedores (
  id           uuid primary key default gen_random_uuid(),
  nombre       text not null check (length(trim(nombre)) > 0),
  dni          text not null default '',
  sexo         text not null default 'M' check (sexo in ('M', 'F')),
  estado_civil text not null default 'soltero',   -- en masculino; el contrato lo pone en femenino si es mujer
  nacionalidad text not null default 'hondureño',
  profesion    text not null default '',
  domicilio    text not null default '',
  activo       boolean not null default true,     -- los inactivos no salen al elegir vendedor
  creado       timestamptz not null default now()
);

-- Una promesa de venta. Guarda una copia de los datos del comprador (y de su representante) tal como van en el contrato.
-- condicion: contado = ya pagado totalmente; pago_final = prima + un solo pago final; cuotas = prima + cuotas mensuales.
create table if not exists public.promesas (
  id               uuid primary key default gen_random_uuid(),
  venta_id         uuid references public.ventas (id) on delete set null,
  vendedor_id      uuid not null references public.vendedores (id) on delete restrict,
  comprador        jsonb not null default '{}',  -- { nombre, dni, sexo, estado_civil, nacionalidad, profesion, domicilio }
  representante    jsonb,                        -- igual que comprador, o null si firma el comprador
  lotes            text[] not null default '{}', -- solo para identificarla: el contrato no menciona los lotes
  area_m2          numeric(12, 2),
  area_vrs2        numeric(12, 2),
  ubicacion        text not null default 'el Barrio Lomas del Puerto',
  colindancias     jsonb not null default '{}',  -- { norte, sur, este, oeste }: "15.80 metros, colinda con …"
  condicion        text not null default 'pago_final' check (condicion in ('contado', 'pago_final', 'cuotas')),
  precio           numeric(14, 2) not null default 0 check (precio >= 0),
  prima            numeric(14, 2) not null default 0 check (prima >= 0),
  prima_recibida   boolean not null default true,
  fecha_pago_final date,
  cuotas           int not null default 0 check (cuotas >= 0),
  cuota            numeric(14, 2) check (cuota > 0),          -- null = saldo / cuotas (la última ajusta los centavos)
  inicio_cuotas    date,                                      -- mes de la primera cuota
  dia_pago         int check (dia_pago between 1 and 31),     -- null = último día de cada mes
  fecha_limite     date,                                      -- a más tardar, todo pagado
  mora             numeric(5, 2) not null default 5 check (mora >= 0),
  gastos           text not null default 'comprador' check (gastos in ('comprador', 'vendedor', 'ambos')),
  fecha_firma      date,
  nota             text not null default '',
  creado           timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists promesas_venta on public.promesas (venta_id);

drop trigger if exists promesas_updated_at on public.promesas;
create trigger promesas_updated_at before update on public.promesas
  for each row execute function public.tocar_updated_at();

-- Seguridad: todo solo para administradores (lectura incluida)
do $$
declare t text;
begin
  foreach t in array array['vendedores', 'promesas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: administradores" on public.%I', t, t);
    execute format('create policy "%s: administradores" on public.%I for all to authenticated using (public.es_admin()) with check (public.es_admin())', t, t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
