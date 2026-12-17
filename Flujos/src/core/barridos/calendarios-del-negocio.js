// Un item por cada calendario configurado: el nodo de Calendar corre una vez
// por item, asi se revisan TODAS las agendas (la del negocio y la de cada
// funcionario), igual que en «Calendarios a revisar» del flujo de reservas.
const cfg = $input.first().json;
const calendarios = Array.isArray(cfg.calendarios) ? cfg.calendarios : [];
return calendarios.map((calendarioARevisar) => ({ json: { ...cfg, calendarioARevisar } }));
