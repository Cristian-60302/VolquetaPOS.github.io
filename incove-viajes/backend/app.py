import os
from datetime import date
from decimal import Decimal
from flask import Flask, request, jsonify
from flask_cors import CORS
from db import get_db_connection

app = Flask(__name__)
# Permitir peticiones desde GitHub Pages y pruebas locales
CORS(app)


def serialize_row(row):
    """Convierte Decimal y date de PostgreSQL a tipos serializables por JSON."""
    if not row:
        return row
    clean = {}
    for k, v in row.items():
        if isinstance(v, Decimal):
            clean[k] = float(v)
        elif isinstance(v, date):
            clean[k] = v.isoformat()
        else:
            clean[k] = v
    return clean


@app.route("/api/health", methods=["GET"])
def health_check():
    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1;")
        return jsonify({"status": "ok", "database": "connected"}), 200
    except Exception as e:
        return jsonify({"status": "error", "detail": str(e)}), 500


# ==========================================
# 1. TRANSPORTADORES / PROVEEDORES
# ==========================================
@app.route("/api/transportadores", methods=["GET"])
def listar_transportadores():
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, nombre, telefono, notas, activo
                FROM transportadores
                WHERE activo = TRUE
                ORDER BY id ASC;
            """)
            rows = [serialize_row(r) for r in cur.fetchall()]
    return jsonify(rows), 200


@app.route("/api/transportadores", methods=["POST"])
def crear_transportador():
    data = request.get_json(silent=True) or {}
    nombre = (data.get("nombre") or "").strip()
    if not nombre:
        return jsonify({"error": "El nombre del transportador es obligatorio"}), 400

    telefono = (data.get("telefono") or "").strip() or None
    notas = (data.get("notas") or "").strip() or None

    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO transportadores (nombre, telefono, notas)
                    VALUES (%s, %s, %s)
                    RETURNING id, nombre, telefono, notas, activo;
                """, (nombre, telefono, notas))
                nuevo = serialize_row(cur.fetchone())
            conn.commit()
        return jsonify(nuevo), 201
    except Exception as e:
        return jsonify({"error": f"No se pudo crear el transportador: {str(e)}"}), 400


@app.route("/api/transportadores/<int:transportador_id>", methods=["PUT"])
def editar_transportador(transportador_id):
    data = request.get_json(silent=True) or {}
    nombre = (data.get("nombre") or "").strip()
    if not nombre:
        return jsonify({"error": "El nombre es obligatorio"}), 400
    telefono = (data.get("telefono") or "").strip() or None
    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    UPDATE transportadores
                    SET nombre = %s, telefono = COALESCE(%s, telefono)
                    WHERE id = %s
                    RETURNING id, nombre, telefono, notas, activo;
                """, (nombre, telefono, transportador_id))
                actualizado = serialize_row(cur.fetchone())
            conn.commit()
        if not actualizado:
            return jsonify({"error": "Transportador no encontrado"}), 404
        return jsonify(actualizado), 200
    except Exception as e:
        return jsonify({"error": f"No se pudo editar: {str(e)}"}), 400


# ==========================================
# CATÁLOGOS DINÁMICOS (CLIENTES, OBRAS, ETC.)
# ==========================================
CATEGORIAS_VALIDAS = {"CLIENTE", "OBRA", "MATERIAL", "PLACA", "CONDUCTOR", "TIPO_VIAJE"}


@app.route("/api/catalogos", methods=["GET"])
def listar_catalogos():
    categoria = request.args.get("categoria")
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            if categoria:
                cat = categoria.upper()
                cur.execute("""
                    SELECT id, categoria, valor
                    FROM catalogos_opciones
                    WHERE activo = TRUE AND categoria = %s
                    ORDER BY valor ASC;
                """, (cat,))
            else:
                cur.execute("""
                    SELECT id, categoria, valor
                    FROM catalogos_opciones
                    WHERE activo = TRUE
                    ORDER BY categoria ASC, valor ASC;
                """)
            rows = [serialize_row(r) for r in cur.fetchall()]
    return jsonify(rows), 200


@app.route("/api/catalogos", methods=["POST"])
def crear_opcion_catalogo():
    data = request.get_json(silent=True) or {}
    categoria = (data.get("categoria") or "").upper().strip()
    valor = (data.get("valor") or "").strip()

    if categoria not in CATEGORIAS_VALIDAS or not valor:
        return jsonify({"error": "Categoría inválida o valor vacío"}), 400

    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO catalogos_opciones (categoria, valor)
                    VALUES (%s, %s)
                    RETURNING id, categoria, valor;
                """, (categoria, valor))
                nuevo = serialize_row(cur.fetchone())
            conn.commit()
        return jsonify(nuevo), 201
    except Exception as e:
        return jsonify({"error": f"Ya existe o no se pudo guardar: {str(e)}"}), 400


@app.route("/api/catalogos/<int:opcion_id>", methods=["PUT"])
def editar_opcion_catalogo(opcion_id):
    data = request.get_json(silent=True) or {}
    valor = (data.get("valor") or "").strip()
    if not valor:
        return jsonify({"error": "El valor no puede estar vacío"}), 400

    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    UPDATE catalogos_opciones
                    SET valor = %s
                    WHERE id = %s
                    RETURNING id, categoria, valor;
                """, (valor, opcion_id))
                actualizado = serialize_row(cur.fetchone())
            conn.commit()
        if not actualizado:
            return jsonify({"error": "Opción no encontrada"}), 404
        return jsonify(actualizado), 200
    except Exception as e:
        return jsonify({"error": f"No se pudo actualizar: {str(e)}"}), 400


# ==========================================
# 2. REGISTRO Y CONSULTA DE VIAJES
# ==========================================
@app.route("/api/viajes", methods=["GET"])
def listar_viajes():
    transportador_id = request.args.get("transportador_id", type=int)
    fecha_inicio = request.args.get("fecha_inicio")
    fecha_fin = request.args.get("fecha_fin")

    query = """
        SELECT v.*, t.nombre AS transportador_nombre
        FROM viajes v
        JOIN transportadores t ON v.transportador_id = t.id
        WHERE 1=1
    """
    params = []

    if transportador_id:
        query += " AND v.transportador_id = %s"
        params.append(transportador_id)
    if fecha_inicio:
        query += " AND v.fecha >= %s"
        params.append(fecha_inicio)
    if fecha_fin:
        query += " AND v.fecha <= %s"
        params.append(fecha_fin)

    query += " ORDER BY v.fecha DESC, v.id DESC LIMIT 200;"

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(query, params)
            rows = [serialize_row(r) for r in cur.fetchall()]
    return jsonify(rows), 200


@app.route("/api/viajes", methods=["POST"])
def registrar_viaje():
    data = request.get_json(silent=True) or {}

    campos_obligatorios = [
        "tipo_operacion", "transportador_id", "cliente_empresa",
        "obra_destino", "material", "tipo_viaje",
        "cantidad_viajes", "valor_unitario_cliente"
    ]
    for campo in campos_obligatorios:
        if data.get(campo) in (None, ""):
            return jsonify({"error": f"Falta el campo obligatorio: {campo}"}), 400

    tipo_operacion = data["tipo_operacion"]
    valor_proveedor = float(data.get("valor_unitario_proveedor") or 0)

    # Si el viaje es propio de INCOVE, el costo a tercero siempre es 0
    if tipo_operacion == "PROPIO":
        valor_proveedor = 0.0

    firma = (data.get("firma_conductor") or "").strip() or None

    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO viajes (
                        fecha, tipo_operacion, transportador_id, nombre_conductor,
                        placa_vehiculo, cliente_empresa, obra_destino, material,
                        tipo_viaje, cantidad_viajes, valor_unitario_proveedor,
                        valor_unitario_cliente, estado_cobro_cliente,
                        firma_conductor, observaciones
                    ) VALUES (
                        COALESCE(%s, CURRENT_DATE), %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, %s,
                        %s, %s
                    )
                    RETURNING *;
                """, (
                    data.get("fecha") or None,
                    tipo_operacion,
                    int(data["transportador_id"]),
                    (data.get("nombre_conductor") or "").strip() or None,
                    (data.get("placa_vehiculo") or "").strip().upper() or None,
                    data["cliente_empresa"].strip(),
                    data["obra_destino"].strip(),
                    data["material"].strip(),
                    data["tipo_viaje"].strip(),
                    int(data["cantidad_viajes"]),
                    valor_proveedor,
                    float(data["valor_unitario_cliente"]),
                    data.get("estado_cobro_cliente", "PENDIENTE"),
                    firma,
                    (data.get("observaciones") or "").strip() or None
                ))
                creado = serialize_row(cur.fetchone())
            conn.commit()
        return jsonify(creado), 201
    except Exception as e:
        return jsonify({"error": f"Error al guardar el viaje: {str(e)}"}), 400


@app.route("/api/viajes/<int:viaje_id>/estado", methods=["PATCH"])
def actualizar_estado_cobro(viaje_id):
    data = request.get_json(silent=True) or {}
    nuevo_estado = data.get("estado_cobro_cliente")
    if nuevo_estado not in ("PENDIENTE", "PAGADO"):
        return jsonify({"error": "Estado inválido. Use PENDIENTE o PAGADO"}), 400

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                UPDATE viajes
                SET estado_cobro_cliente = %s
                WHERE id = %s
                RETURNING id, estado_cobro_cliente;
            """, (nuevo_estado, viaje_id))
            actualizado = serialize_row(cur.fetchone())
        conn.commit()

    if not actualizado:
        return jsonify({"error": "Viaje no encontrado"}), 404
    return jsonify(actualizado), 200


# ==========================================
# 3. CUENTAS POR PAGAR (DEUDA Y ABONOS)
# ==========================================
@app.route("/api/deuda-transportador/<int:transportador_id>", methods=["GET"])
def estado_cuenta_transportador(transportador_id):
    fecha_inicio = request.args.get("fecha_inicio")
    fecha_fin = request.args.get("fecha_fin")

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            # Info del transportador
            cur.execute("SELECT * FROM transportadores WHERE id = %s;", (transportador_id,))
            transportador = serialize_row(cur.fetchone())
            if not transportador:
                return jsonify({"error": "Transportador no encontrado"}), 404

            # Totales históricos globales (cuenta corriente real)
            cur.execute("""
                SELECT COALESCE(SUM(total_costo_proveedor), 0) AS total_deuda
                FROM viajes
                WHERE transportador_id = %s AND tipo_operacion = 'INTERMEDIACION';
            """, (transportador_id,))
            total_deuda = float(cur.fetchone()["total_deuda"])

            cur.execute("""
                SELECT COALESCE(SUM(monto), 0) AS total_abonado
                FROM abonos_transportadores
                WHERE transportador_id = %s;
            """, (transportador_id,))
            total_abonado = float(cur.fetchone()["total_abonado"])

            # Detalle de viajes (filtrable por fecha para generar factura parcial)
            q_viajes = """
                SELECT id, fecha, material, tipo_viaje, nombre_conductor, placa_vehiculo,
                       cliente_empresa, obra_destino, cantidad_viajes,
                       valor_unitario_proveedor, total_costo_proveedor,
                       (firma_conductor IS NOT NULL) AS tiene_firma
                FROM viajes
                WHERE transportador_id = %s AND tipo_operacion = 'INTERMEDIACION'
            """
            p_viajes = [transportador_id]
            if fecha_inicio:
                q_viajes += " AND fecha >= %s"
                p_viajes.append(fecha_inicio)
            if fecha_fin:
                q_viajes += " AND fecha <= %s"
                p_viajes.append(fecha_fin)
            q_viajes += " ORDER BY fecha ASC, id ASC;"

            cur.execute(q_viajes, p_viajes)
            viajes = [serialize_row(r) for r in cur.fetchall()]

            # Historial de abonos
            cur.execute("""
                SELECT id, fecha_abono, monto, metodo_pago, comprobante_ref, observaciones
                FROM abonos_transportadores
                WHERE transportador_id = %s
                ORDER BY fecha_abono DESC, id DESC;
            """, (transportador_id,))
            abonos = [serialize_row(r) for r in cur.fetchall()]

    subtotal_periodo = sum(v["total_costo_proveedor"] for v in viajes)

    return jsonify({
        "transportador": transportador,
        "resumen_global": {
            "total_deuda_historica": total_deuda,
            "total_abonado_historico": total_abonado,
            "saldo_pendiente": total_deuda - total_abonado
        },
        "periodo_consultado": {
            "fecha_inicio": fecha_inicio,
            "fecha_fin": fecha_fin,
            "subtotal_viajes_periodo": subtotal_periodo,
            "cantidad_registros": len(viajes)
        },
        "viajes": viajes,
        "abonos": abonos
    }), 200


@app.route("/api/abonos", methods=["POST"])
def registrar_abono():
    data = request.get_json(silent=True) or {}
    if not data.get("transportador_id") or not data.get("monto") or not data.get("metodo_pago"):
        return jsonify({"error": "transportador_id, monto y metodo_pago son obligatorios"}), 400

    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO abonos_transportadores (
                        transportador_id, fecha_abono, monto, metodo_pago, comprobante_ref, observaciones
                    ) VALUES (
                        %s, COALESCE(%s, CURRENT_DATE), %s, %s, %s, %s
                    )
                    RETURNING *;
                """, (
                    int(data["transportador_id"]),
                    data.get("fecha_abono") or None,
                    float(data["monto"]),
                    data["metodo_pago"].strip(),
                    (data.get("comprobante_ref") or "").strip() or None,
                    (data.get("observaciones") or "").strip() or None
                ))
                abono = serialize_row(cur.fetchone())
            conn.commit()
        return jsonify(abono), 201
    except Exception as e:
        return jsonify({"error": f"No se pudo registrar el abono: {str(e)}"}), 400


# ==========================================
# 4. RESUMEN FINANCIERO (FILTRABLE POR FECHAS)
# ==========================================
@app.route("/api/resumen", methods=["GET"])
def resumen_financiero():
    fecha_inicio = request.args.get("fecha_inicio")
    fecha_fin = request.args.get("fecha_fin")

    q_viajes = """
        SELECT
            COALESCE(SUM(cantidad_viajes), 0) AS total_viajes,
            COALESCE(SUM(total_venta_cliente), 0) AS total_facturado_clientes,
            COALESCE(SUM(total_costo_proveedor), 0) AS total_costo_proveedores,
            COALESCE(SUM(ganancia_neta), 0) AS ganancia_neta_total,
            COALESCE(SUM(CASE WHEN estado_cobro_cliente = 'PENDIENTE' THEN total_venta_cliente ELSE 0 END), 0) AS por_cobrar_clientes
        FROM viajes
        WHERE 1=1
    """
    p_viajes = []
    if fecha_inicio:
        q_viajes += " AND fecha >= %s"
        p_viajes.append(fecha_inicio)
    if fecha_fin:
        q_viajes += " AND fecha <= %s"
        p_viajes.append(fecha_fin)

    q_abonos = "SELECT COALESCE(SUM(monto), 0) AS total_abonado FROM abonos_transportadores WHERE 1=1"
    p_abonos = []
    if fecha_inicio:
        q_abonos += " AND fecha_abono >= %s"
        p_abonos.append(fecha_inicio)
    if fecha_fin:
        q_abonos += " AND fecha_abono <= %s"
        p_abonos.append(fecha_fin)

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(q_viajes, p_viajes)
            viajes_stats = serialize_row(cur.fetchone())

            cur.execute(q_abonos, p_abonos)
            total_abonado = float(cur.fetchone()["total_abonado"])

    viajes_stats["por_pagar_proveedores"] = viajes_stats["total_costo_proveedores"] - total_abonado
    return jsonify(viajes_stats), 200


if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True)
