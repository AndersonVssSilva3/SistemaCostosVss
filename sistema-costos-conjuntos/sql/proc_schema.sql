-- ==================== SISTEMA DE COSTOS POR PROCESO ====================
-- Ejecutar en Supabase → SQL Editor del proyecto cngdylllnpwbcscbeucq.
-- Es re-ejecutable: no borra datos.

-- Un modelo por período (mes 'YYYY-MM'): departamentos, unidades y costos en JSON
create table if not exists proc_modelos (
    periodo     text primary key,
    caso        text,
    datos       jsonb not null default '{}'::jsonb,
    cerrado     boolean not null default false,
    created_at  timestamptz default now(),
    updated_at  timestamptz default now()
);

-- Historial de cambios (bitácora de auditoría)
create table if not exists proc_bitacora (
    id          bigserial primary key,
    periodo     text not null,
    accion      text not null,
    detalle     text,
    usuario     text,
    created_at  timestamptz default now()
);
create index if not exists proc_bitacora_periodo_idx on proc_bitacora (periodo, id desc);

-- Acceso desde la aplicación (misma política abierta que el resto de tablas del sistema)
do $$
declare t text;
begin
    foreach t in array array['proc_modelos', 'proc_bitacora']
    loop
        execute format('alter table %I enable row level security', t);
        execute format('drop policy if exists %I on %I', t || '_acceso', t);
        execute format('create policy %I on %I for all to anon, authenticated using (true) with check (true)',
                       t || '_acceso', t);
    end loop;
end $$;
