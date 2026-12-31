export function physical(name: string) {
  return !/print to pdf|xps|onenote|fax/i.test(name);
}

export function routing(stations, printers, settings, selected, now) {
  const route =
    settings.kind === "Photo" ? "photo" : settings.color ? "colour" : "mono";
  const paired = stations.filter((s) => s.enabled);
  const active = paired.filter((s) => s.seen > now - 60000);
  const available = printers.filter(
    (p) =>
      active.some((s) => s._id === p.station) &&
      physical(p.name) &&
      !p.data.error,
  );
  const choices = available.filter(
    (p) =>
      (!settings.color || p.data.color) && (!settings.duplex || p.data.duplex),
  );
  const fallback = choices.find((p) =>
    active.some((s) => s._id === p.station && s.routes?.[route] === p.name),
  );
  const target = selected ? choices.find((p) => p._id === selected) : fallback;
  const reason = target
    ? ""
    : !paired.length
      ? "Pair a Windows print station to use automatic printing."
      : !active.length
        ? "Print station offline. Open KLB on the printer computer."
        : !available.length
          ? "No physical printer is ready. Check the Windows printer and its connection."
          : !choices.length
            ? "No ready printer supports the requested colour or duplex settings."
            : selected
              ? "The selected printer is unavailable. Choose another printer."
              : "Choose a printer or set a default for " +
                route +
                " in the Windows app.";
  return { choices, fallback, target, reason };
}
