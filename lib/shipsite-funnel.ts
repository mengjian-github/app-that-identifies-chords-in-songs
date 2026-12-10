// The selling funnel's marks: a card shown at a paywall moment reports paywall_shown,
// a click on its call to action reports cta_click, both read straight from the DOM
// attributes the Paywall cards set (data-shipsite-paywall, data-shipsite-cta).
type Emit = (name: string, props?: Record<string, string | number | boolean>) => void;

export function installShipsiteFunnel(emit: Emit): void {
  const w = window as any;
  if (w.__shipsiteFunnel) return;
  w.__shipsiteFunnel = true;

  const shown = new WeakSet<Element>();

  const readProps = (el: Element, attr: string): Record<string, string> => {
    const props: Record<string, string> = {};
    for (const name of ["moment", "offer", "product", "variant", "reason", "where", "experiment"]) {
      const value = el.getAttribute(`data-${name}`);
      if (value) props[name] = value;
    }
    if (attr) props.attr = attr;
    return props;
  };

  const watch = (el: Element) => {
    if (shown.has(el)) return;
    if (el.hasAttribute("data-shipsite-paywall")) {
      shown.add(el);
      emit("paywall_shown", readProps(el, "paywall"));
    }
  };

  const scan = (root: Element) => {
    watch(root);
    root.querySelectorAll?.("[data-shipsite-paywall]").forEach(watch);
  };
  scan(document.documentElement);

  new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === "childList") change.addedNodes.forEach((node) => {
        if (node instanceof Element) scan(node);
      });
      if (change.type === "attributes" && change.target instanceof Element) scan(change.target);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true });

  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const control = target?.closest?.("[data-shipsite-cta]");
    if (!control) return;
    emit("cta_click", readProps(control, "cta"));
  }, true);
}
