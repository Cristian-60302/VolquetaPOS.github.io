// ==========================================
// CONFIGURACIÓN DE ENTORNO (LOCAL VS NUBE)
// ==========================================
const IS_LOCAL = ["localhost", "127.0.0.1", ""].includes(window.location.hostname);
const API_BASE_URL = IS_LOCAL
  ? "http://127.0.0.1:5000/api"
  : "https://volquetapos-github-io.onrender.com/api";

const fmtCOP = (valor) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(Number(valor) || 0);

// Convierte "1.600.000" -> 1600000 (número limpio para cálculos y API)
const limpiarNumero = (valor) => {
  const soloDigitos = String(valor || "").replace(/\D/g, "");
  return soloDigitos ? Number(soloDigitos) : 0;
};

// Formatea cualquier input con clase .input-moneda mientras escribes
const inicializarInputsMoneda = () => {
  document.querySelectorAll(".input-moneda").forEach((input) => {
    input.addEventListener("input", () => {
      const limpio = input.value.replace(/\D/g, "");
      input.value = limpio
        ? new Intl.NumberFormat("es-CO").format(Number(limpio))
        : "";
    });
  });
};

const hoyISO = () => {
  const d = new Date();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().split("T")[0];
};

const inicioMesISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

let catalogosCache = [];

// ==========================================
// INICIALIZACIÓN GENERAL
// ==========================================
document.addEventListener("DOMContentLoaded", async () => {
  document.getElementById("fecha").value = hoyISO();
  document.getElementById("abono-fecha").value = hoyISO();
  document.getElementById("fac-emision").textContent = hoyISO();

  document.getElementById("kpi-desde").value = inicioMesISO();
  document.getElementById("kpi-hasta").value = hoyISO();

  inicializarInputsMoneda();
  inicializarTabs();
  inicializarFiltroKPIs();
  inicializarCatalogosBotones();
  inicializarFormularioViaje();
  inicializarFirmaCanvas();
  inicializarCalculadora();
  inicializarCuentasPorPagar();

  await verificarConexion();
  await cargarTransportadores();
  await cargarCatalogos();
  await cargarResumenKPIs();
  await cargarHistorialViajes();
});

async function verificarConexion() {
  const badge = document.getElementById("api-status");
  try {
    const res = await fetch(`${API_BASE_URL}/health`);
    if (!res.ok) throw new Error("API no disponible");
    badge.textContent = "Conectado a Neon";
    badge.className = "badge badge-ok";
  } catch (err) {
    badge.textContent = "Sin conexión API";
    badge.className = "badge badge-warn";
    console.error("Error de conexión con backend:", err);
  }
}

// ==========================================
// NAVEGACIÓN POR PESTAÑAS
// ==========================================
function inicializarTabs() {
  const buttons = document.querySelectorAll(".tab-btn");
  const panels = document.querySelectorAll(".tab-panel");

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      buttons.forEach((b) => b.classList.remove("active"));
      panels.forEach((p) => p.classList.remove("active"));

      btn.classList.add("active");
      const target = document.getElementById(btn.dataset.tab);
      if (target) target.classList.add("active");

      if (btn.dataset.tab === "tab-historial") cargarHistorialViajes();
      if (btn.dataset.tab === "tab-cuentas") consultarEstadoCuenta();
    });
  });
}

// ==========================================
// FILTRO POR FECHAS Y KPIS
// ==========================================
function inicializarFiltroKPIs() {
  document.getElementById("btn-kpi-filtrar").addEventListener("click", () => {
    cargarResumenKPIs();
    cargarHistorialViajes();
  });

  document.getElementById("btn-kpi-mes").addEventListener("click", () => {
    document.getElementById("kpi-desde").value = inicioMesISO();
    document.getElementById("kpi-hasta").value = hoyISO();
    cargarResumenKPIs();
    cargarHistorialViajes();
  });

  document.getElementById("btn-kpi-todo").addEventListener("click", () => {
    document.getElementById("kpi-desde").value = "";
    document.getElementById("kpi-hasta").value = "";
    cargarResumenKPIs();
    cargarHistorialViajes();
  });
}

async function cargarResumenKPIs() {
  const desde = document.getElementById("kpi-desde").value;
  const hasta = document.getElementById("kpi-hasta").value;
  const params = new URLSearchParams();
  if (desde) params.append("fecha_inicio", desde);
  if (hasta) params.append("fecha_fin", hasta);

  try {
    const res = await fetch(`${API_BASE_URL}/resumen?${params.toString()}`);
    const data = await res.json();
    document.getElementById("kpi-ventas").textContent = fmtCOP(data.total_facturado_clientes);
    document.getElementById("kpi-costos").textContent = fmtCOP(data.total_costo_proveedores);
    document.getElementById("kpi-ganancia").textContent = fmtCOP(data.ganancia_neta_total);
    document.getElementById("kpi-por-pagar").textContent = fmtCOP(data.por_pagar_proveedores);
  } catch (err) {
    console.error("Error cargando KPIs:", err);
  }
}

// ==========================================
// CATÁLOGOS DINÁMICOS (+ Y ✎)
// ==========================================
async function cargarCatalogos(seleccionarCat = null, seleccionarValor = null) {
  try {
    const res = await fetch(`${API_BASE_URL}/catalogos`);
    catalogosCache = await res.json();

    const selects = document.querySelectorAll("select[data-cat]");
    selects.forEach((sel) => {
      const cat = sel.dataset.cat;
      const valorActual = sel.value;
      const opciones = catalogosCache.filter((c) => c.categoria === cat);

      sel.innerHTML = "";
      if (!sel.required) {
        sel.add(new Option("-- Opcional --", ""));
      } else if (opciones.length === 0) {
        sel.add(new Option("-- Agrega una opción con + --", ""));
      }

      opciones.forEach((op) => {
        const opt = new Option(op.valor, op.valor);
        opt.dataset.id = op.id;
        sel.add(opt);
      });

      if (seleccionarCat === cat && seleccionarValor) {
        sel.value = seleccionarValor;
      } else if (valorActual) {
        sel.value = valorActual;
      }
    });
  } catch (err) {
    console.error("Error cargando catálogos:", err);
  }
}

function inicializarCatalogosBotones() {
  document.querySelectorAll(".btn-add-cat").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const cat = btn.dataset.cat;
      const label = btn.dataset.label;
      const valor = prompt(`Agregar nuevo(a) ${label}:`);
      if (!valor || !valor.trim()) return;

      const valorFinal = cat === "PLACA" ? valor.trim().toUpperCase() : valor.trim();

      try {
        const res = await fetch(`${API_BASE_URL}/catalogos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ categoria: cat, valor: valorFinal }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "No se pudo agregar");

        await cargarCatalogos(cat, data.valor);
      } catch (err) {
        alert(err.message);
      }
    });
  });

  document.querySelectorAll(".btn-edit-cat").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const cat = btn.dataset.cat;
      const label = btn.dataset.label;
      const sel = document.querySelector(`select[data-cat="${cat}"]`);
      const opt = sel.options[sel.selectedIndex];
      const opcionId = opt?.dataset?.id;

      if (!opcionId) return alert(`Seleccione primero una opción de ${label} para editar.`);

      const nuevoValor = prompt(`Editar ${label}:`, opt.value);
      if (!nuevoValor || !nuevoValor.trim() || nuevoValor.trim() === opt.value) return;

      const valorFinal = cat === "PLACA" ? nuevoValor.trim().toUpperCase() : nuevoValor.trim();

      try {
        const res = await fetch(`${API_BASE_URL}/catalogos/${opcionId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ valor: valorFinal }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "No se pudo editar");

        await cargarCatalogos(cat, data.valor);
      } catch (err) {
        alert(err.message);
      }
    });
  });
}

// ==========================================
// TRANSPORTADORES (+ Y ✎)
// ==========================================
async function cargarTransportadores(seleccionarId = null) {
  try {
    const res = await fetch(`${API_BASE_URL}/transportadores`);
    const lista = await res.json();

    const selViaje = document.getElementById("transportador_id");
    const selCxp = document.getElementById("cxp-transportador");

    selViaje.innerHTML = "";
    selCxp.innerHTML = "";

    lista.forEach((t) => {
      selViaje.add(new Option(t.nombre, t.id));
      if (!t.nombre.toLowerCase().includes("flota propia")) {
        selCxp.add(new Option(t.nombre, t.id));
      }
    });

    if (selCxp.options.length === 0 && lista.length > 0) {
      lista.forEach((t) => selCxp.add(new Option(t.nombre, t.id)));
    }
    if (seleccionarId) selViaje.value = seleccionarId;
  } catch (err) {
    console.error("Error cargando transportadores:", err);
  }
}

// ==========================================
// MÓDULO 1: REGISTRO DE VIAJES Y CÁLCULO EN VIVO
// ==========================================
function inicializarFormularioViaje() {
  const tipoOp = document.getElementById("tipo_operacion");
  const grupoCosto = document.getElementById("grupo-costo-proveedor");
  const prevBoxCosto = document.getElementById("prev-box-costo");
  const inputCosto = document.getElementById("valor_unitario_proveedor");
  const inputVenta = document.getElementById("valor_unitario_cliente");
  const inputCant = document.getElementById("cantidad_viajes");
  const selTransp = document.getElementById("transportador_id");

  const actualizarVistaOperacion = () => {
    const esIntermediacion = tipoOp.value === "INTERMEDIACION";
    grupoCosto.classList.toggle("hidden", !esIntermediacion);
    prevBoxCosto.classList.toggle("hidden", !esIntermediacion);
    inputCosto.required = esIntermediacion;

    if (!esIntermediacion) {
      inputCosto.value = "";
      for (const opt of selTransp.options) {
        if (opt.text.toLowerCase().includes("flota propia")) {
          selTransp.value = opt.value;
          break;
        }
      }
    } else {
      for (const opt of selTransp.options) {
        if (!opt.text.toLowerCase().includes("flota propia")) {
          selTransp.value = opt.value;
          break;
        }
      }
    }
    recalcularPrevia();
  };

  const recalcularPrevia = () => {
    const cant = Math.max(0, Number(inputCant.value) || 0);
    const vCliente = limpiarNumero(inputVenta.value);
    const vProv = tipoOp.value === "INTERMEDIACION" ? limpiarNumero(inputCosto.value) : 0;

    document.getElementById("prev-venta").textContent = fmtCOP(cant * vCliente);
    document.getElementById("prev-costo").textContent = fmtCOP(cant * vProv);
    document.getElementById("prev-ganancia").textContent = fmtCOP(cant * (vCliente - vProv));
  };

  tipoOp.addEventListener("change", actualizarVistaOperacion);
  [inputCant, inputVenta, inputCosto].forEach((el) => el.addEventListener("input", recalcularPrevia));

  document.getElementById("btn-nuevo-transp").addEventListener("click", async () => {
    const nombre = prompt("Nombre del nuevo transportador o dueño de volqueta:");
    if (!nombre || !nombre.trim()) return;
    const telefono = prompt("Teléfono de contacto (opcional):") || "";

    try {
      const res = await fetch(`${API_BASE_URL}/transportadores`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: nombre.trim(), telefono: telefono.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error creando transportador");
      await cargarTransportadores(data.id);
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("btn-editar-transp").addEventListener("click", async () => {
    const opt = selTransp.options[selTransp.selectedIndex];
    if (!opt) return;
    const nuevoNombre = prompt("Editar nombre del transportador:", opt.text);
    if (!nuevoNombre || !nuevoNombre.trim() || nuevoNombre.trim() === opt.text) return;

    try {
      const res = await fetch(`${API_BASE_URL}/transportadores/${opt.value}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: nuevoNombre.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error editando transportador");
      await cargarTransportadores(data.id);
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("form-viaje").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btn-guardar-viaje");
    btn.disabled = true;
    btn.textContent = "Guardando...";

    const payload = {
      tipo_operacion: tipoOp.value,
      fecha: document.getElementById("fecha").value,
      transportador_id: Number(selTransp.value),
      cliente_empresa: document.getElementById("cliente_empresa").value,
      obra_destino: document.getElementById("obra_destino").value,
      material: document.getElementById("material").value,
      tipo_viaje: document.getElementById("tipo_viaje").value,
      nombre_conductor: document.getElementById("nombre_conductor").value,
      placa_vehiculo: document.getElementById("placa_vehiculo").value,
      cantidad_viajes: Number(inputCant.value),
      valor_unitario_cliente: limpiarNumero(inputVenta.value),
      valor_unitario_proveedor: tipoOp.value === "INTERMEDIACION" ? limpiarNumero(inputCosto.value) : 0,
      estado_cobro_cliente: document.getElementById("estado_cobro_cliente").value,
      observaciones: document.getElementById("observaciones").value,
      firma_conductor: obtenerFirmaBase64(),
    };

    try {
      const res = await fetch(`${API_BASE_URL}/viajes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo guardar el viaje");

      alert("Viaje registrado correctamente.");
      document.getElementById("valor_unitario_cliente").value = "";
      document.getElementById("valor_unitario_proveedor").value = "";
      document.getElementById("observaciones").value = "";
      document.getElementById("cantidad_viajes").value = 1;
      document.getElementById("fecha").value = hoyISO();
      limpiarFirmaCanvas();
      recalcularPrevia();
      await cargarResumenKPIs();
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = "Guardar Registro de Viaje";
    }
  });
}

// ==========================================
// FIRMA DIGITAL OPCIONAL EN CANVAS
// ==========================================
let firmaCanvas, firmaCtx, dibujando = false, tieneTrazos = false;

function inicializarFirmaCanvas() {
  firmaCanvas = document.getElementById("canvas-firma");
  firmaCtx = firmaCanvas.getContext("2d");
  firmaCtx.strokeStyle = "#0f172a";
  firmaCtx.lineWidth = 2.4;
  firmaCtx.lineCap = "round";
  firmaCtx.lineJoin = "round";

  const obtenerPosicion = (e) => {
    const rect = firmaCanvas.getBoundingClientRect();
    const scaleX = firmaCanvas.width / rect.width;
    const scaleY = firmaCanvas.height / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const iniciarTrazo = (e) => {
    dibujando = true;
    tieneTrazos = true;
    const pos = obtenerPosicion(e);
    firmaCtx.beginPath();
    firmaCtx.moveTo(pos.x, pos.y);
  };

  const moverTrazo = (e) => {
    if (!dibujando) return;
    if (e.cancelable) e.preventDefault();
    const pos = obtenerPosicion(e);
    firmaCtx.lineTo(pos.x, pos.y);
    firmaCtx.stroke();
  };

  const terminarTrazo = () => { dibujando = false; };

  firmaCanvas.addEventListener("mousedown", iniciarTrazo);
  firmaCanvas.addEventListener("mousemove", moverTrazo);
  window.addEventListener("mouseup", terminarTrazo);
  firmaCanvas.addEventListener("touchstart", iniciarTrazo, { passive: false });
  firmaCanvas.addEventListener("touchmove", moverTrazo, { passive: false });
  firmaCanvas.addEventListener("touchend", terminarTrazo);

  document.getElementById("btn-limpiar-firma").addEventListener("click", limpiarFirmaCanvas);
}

function limpiarFirmaCanvas() {
  if (!firmaCtx) return;
  firmaCtx.clearRect(0, 0, firmaCanvas.width, firmaCanvas.height);
  tieneTrazos = false;
}

function obtenerFirmaBase64() {
  if (!tieneTrazos) return null;
  return firmaCanvas.toDataURL("image/png");
}

// ==========================================
// MÓDULO 2: HISTORIAL DE VIAJES
// ==========================================
async function cargarHistorialViajes() {
  const tbody = document.getElementById("tbody-viajes");
  const desde = document.getElementById("kpi-desde").value;
  const hasta = document.getElementById("kpi-hasta").value;
  const params = new URLSearchParams();
  if (desde) params.append("fecha_inicio", desde);
  if (hasta) params.append("fecha_fin", hasta);

  try {
    const res = await fetch(`${API_BASE_URL}/viajes?${params.toString()}`);
    const viajes = await res.json();

    if (!viajes.length) {
      tbody.innerHTML = `<tr><td colspan="9" class="text-center">No hay viajes registrados en este rango de fechas.</td></tr>`;
      return;
    }

    tbody.innerHTML = viajes
      .map((v) => {
        const esPagado = v.estado_cobro_cliente === "PAGADO";
        const badgeCobro = `<button type="button" class="btn-sm ${
          esPagado ? "badge-ok" : "badge-warn"
        }" style="border:none;cursor:pointer;" onclick="alternarEstadoCobro(${v.id}, '${
          esPagado ? "PENDIENTE" : "PAGADO"
        }')">${v.estado_cobro_cliente}</button>`;

        const infoConductor = [v.transportador_nombre, v.nombre_conductor, v.placa_vehiculo]
          .filter(Boolean)
          .join(" • ");

        return `
          <tr>
            <td>${v.fecha}</td>
            <td><strong>${v.cliente_empresa}</strong><br><small>${v.obra_destino}</small></td>
            <td>${v.material}<br><small>${v.tipo_viaje}</small></td>
            <td>${infoConductor} ${v.firma_conductor ? "✍️" : ""}</td>
            <td><strong>${v.cantidad_viajes}</strong></td>
            <td>${fmtCOP(v.total_venta_cliente)}</td>
            <td>${fmtCOP(v.total_costo_proveedor)}</td>
            <td style="color:var(--success);font-weight:700;">${fmtCOP(v.ganancia_neta)}</td>
            <td>${badgeCobro}</td>
          </tr>
        `;
      })
      .join("");
  } catch {
    tbody.innerHTML = `<tr><td colspan="9" class="text-center">Error cargando viajes.</td></tr>`;
  }
}

document.getElementById("btn-refrescar-viajes")?.addEventListener("click", cargarHistorialViajes);

window.alternarEstadoCobro = async (id, nuevoEstado) => {
  try {
    const res = await fetch(`${API_BASE_URL}/viajes/${id}/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado_cobro_cliente: nuevoEstado }),
    });
    if (res.ok) {
      await cargarHistorialViajes();
      await cargarResumenKPIs();
    }
  } catch {
    alert("No se pudo actualizar el estado de cobro.");
  }
};

// ==========================================
// MÓDULO 3: CUENTAS POR PAGAR Y FACTURA
// ==========================================
function inicializarCuentasPorPagar() {
  document.getElementById("btn-consultar-cxp").addEventListener("click", consultarEstadoCuenta);
  document.getElementById("btn-imprimir-factura").addEventListener("click", () => window.print());

  document.getElementById("form-abono").addEventListener("submit", async (e) => {
    e.preventDefault();
    const transportadorId = Number(document.getElementById("cxp-transportador").value);
    if (!transportadorId) return alert("Seleccione un transportador primero.");

    const payload = {
      transportador_id: transportadorId,
      fecha_abono: document.getElementById("abono-fecha").value,
      monto: limpiarNumero(document.getElementById("abono-monto").value),
      metodo_pago: document.getElementById("abono-metodo").value,
      comprobante_ref: document.getElementById("abono-ref").value,
    };

    try {
      const res = await fetch(`${API_BASE_URL}/abonos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error registrando abono");

      alert("Abono registrado correctamente.");
      document.getElementById("abono-monto").value = "";
      document.getElementById("abono-ref").value = "";
      await consultarEstadoCuenta();
      await cargarResumenKPIs();
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
  });
}

async function consultarEstadoCuenta() {
  const id = document.getElementById("cxp-transportador").value;
  if (!id) return;

  const desde = document.getElementById("cxp-desde").value;
  const hasta = document.getElementById("cxp-hasta").value;
  const params = new URLSearchParams();
  if (desde) params.append("fecha_inicio", desde);
  if (hasta) params.append("fecha_fin", hasta);

  try {
    const res = await fetch(`${API_BASE_URL}/deuda-transportador/${id}?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Error consultando cuenta");

    document.getElementById("fac-proveedor").textContent = data.transportador.nombre;
    document.getElementById("fac-periodo").textContent =
      desde || hasta ? `${desde || "Inicio"} a ${hasta || "Hoy"}` : "Histórico completo";

    document.getElementById("fac-total-deuda").textContent = fmtCOP(data.resumen_global.total_deuda_historica);
    document.getElementById("fac-total-abonado").textContent = fmtCOP(data.resumen_global.total_abonado_historico);
    document.getElementById("fac-saldo-pendiente").textContent = fmtCOP(data.resumen_global.saldo_pendiente);
    document.getElementById("fac-subtotal-periodo").textContent = fmtCOP(data.periodo_consultado.subtotal_viajes_periodo);

    const tbodyViajes = document.getElementById("fac-tbody-viajes");
    if (!data.viajes.length) {
      tbodyViajes.innerHTML = `<tr><td colspan="8" class="text-center">No hay viajes en este rango.</td></tr>`;
    } else {
      tbodyViajes.innerHTML = data.viajes
        .map(
          (v) => `
          <tr>
            <td>${v.fecha}</td>
            <td>${v.material}</td>
            <td>${v.tipo_viaje}</td>
            <td>${[v.nombre_conductor, v.placa_vehiculo].filter(Boolean).join(" / ") || "-"}</td>
            <td>${v.obra_destino}</td>
            <td>${v.cantidad_viajes}</td>
            <td>${fmtCOP(v.valor_unitario_proveedor)}</td>
            <td><strong>${fmtCOP(v.total_costo_proveedor)}</strong></td>
          </tr>
        `
        )
        .join("");
    }

    const tbodyAbonos = document.getElementById("fac-tbody-abonos");
    if (!data.abonos.length) {
      tbodyAbonos.innerHTML = `<tr><td colspan="4" class="text-center">Sin abonos registrados.</td></tr>`;
    } else {
      tbodyAbonos.innerHTML = data.abonos
        .map(
          (a) => `
          <tr>
            <td>${a.fecha_abono}</td>
            <td>${a.metodo_pago}</td>
            <td>${a.comprobante_ref || "-"}</td>
            <td><strong>${fmtCOP(a.monto)}</strong></td>
          </tr>
        `
        )
        .join("");
    }
  } catch (err) {
    alert(err.message);
  }
}

// ==========================================
// CALCULADORA FLOTANTE
// ==========================================
let calcExpresion = "";
let ultimoResultadoCalc = 0;

function inicializarCalculadora() {
  const fab = document.getElementById("fab-calc");
  const drawer = document.getElementById("calc-drawer");
  const display = document.getElementById("calc-display");
  const history = document.getElementById("calc-history");

  fab.addEventListener("click", () => drawer.classList.toggle("hidden"));
  document.getElementById("btn-cerrar-calc").addEventListener("click", () => drawer.classList.add("hidden"));

  const evaluarSeguro = (expr) => {
    const limpia = expr.replace(/(\d+(\.\d+)?)%/g, "($1/100)");
    if (!/^[0-9+\-*/().\s]+$/.test(limpia)) throw new Error("Expresión inválida");
    const resultado = Function(`"use strict"; return (${limpia})`)();
    if (!Number.isFinite(resultado)) throw new Error("Error matemático");
    return Math.round(resultado * 100) / 100;
  };

  document.querySelectorAll(".calc-keys button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.key;

      if (key === "C") {
        calcExpresion = "";
        history.textContent = "";
        display.value = "0";
        return;
      }
      if (key === "BACK") {
        calcExpresion = calcExpresion.slice(0, -1);
        display.value = calcExpresion || "0";
        return;
      }
      if (key === "=") {
        if (!calcExpresion) return;
        try {
          const res = evaluarSeguro(calcExpresion);
          history.textContent = `${calcExpresion} =`;
          display.value = res;
          ultimoResultadoCalc = res;
          calcExpresion = String(res);
        } catch {
          display.value = "Error";
          calcExpresion = "";
        }
        return;
      }
      calcExpresion += key;
      display.value = calcExpresion;
    });
  });

  document.getElementById("btn-copiar-calc").addEventListener("click", async () => {
    const val = Number(display.value) || ultimoResultadoCalc || 0;
    try {
      await navigator.clipboard.writeText(String(val));
      alert(`Resultado (${val}) copiado.`);
    } catch {
      alert(`Resultado: ${val}`);
    }
  });

  document.querySelectorAll(".btn-paste-calc").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetInput = document.getElementById(btn.dataset.target);
      const val = Number(display.value) || ultimoResultadoCalc || 0;
      if (targetInput && val > 0) {
        targetInput.value = new Intl.NumberFormat("es-CO").format(Math.round(val));
        targetInput.dispatchEvent(new Event("input"));
      } else {
        drawer.classList.remove("hidden");
      }
    });
  });
}
