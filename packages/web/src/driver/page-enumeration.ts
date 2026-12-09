import type { WebPageFactLimits, WebPageFacts } from './model';

type Fact = { role: string; name: string };
interface PageTools {
  visible: typeof visible;
  fieldRole: typeof fieldRole;
  nativeRole: typeof nativeRole;
  controlName: typeof controlName;
  nativeName: typeof nativeName;
  nativeFact: typeof nativeFact;
  explicitFact: typeof explicitFact;
  fact: typeof fact;
}

function visible(node: HTMLElement): boolean {
  for (let parent: HTMLElement | null = node; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (
      parent.hidden ||
      parent.hasAttribute('inert') ||
      parent.getAttribute('aria-hidden')?.toLowerCase() === 'true' ||
      style.display === 'none' ||
      style.visibility !== 'visible' ||
      style.contentVisibility === 'hidden'
    )
      return false;
  }
  return true;
}

function fieldRole(node: HTMLElement): string | null {
  if (node instanceof HTMLSelectElement)
    return node.multiple || node.size > 1 ? 'listbox' : 'combobox';
  if (node instanceof HTMLTextAreaElement) return 'textbox';
  if (!(node instanceof HTMLInputElement) || node.hasAttribute('list')) return null;
  const roles: Record<string, string> = {
    text: 'textbox',
    email: 'textbox',
    tel: 'textbox',
    url: 'textbox',
    search: 'searchbox',
    checkbox: 'checkbox',
    radio: 'radio',
    number: 'spinbutton',
    range: 'slider',
  };
  return roles[node.type] ?? null;
}

function nativeRole(node: HTMLElement, getFieldRole: typeof fieldRole): string | null {
  if (node instanceof HTMLButtonElement) return 'button';
  if (node instanceof HTMLAnchorElement && node.hasAttribute('href')) return 'link';
  if (node instanceof HTMLFormElement && node.getAttribute('aria-label')?.trim()) return 'form';
  return getFieldRole(node);
}

function controlName(node: HTMLElement): string {
  if (!(
    node instanceof HTMLInputElement ||
    node instanceof HTMLSelectElement ||
    node instanceof HTMLTextAreaElement
  ))
    return '';
  const labels = node.labels;
  if (labels?.length === 1 && labels[0]?.children.length === 0)
    return labels[0].textContent?.trim() ?? '';
  return '';
}

function nativeName(node: HTMLElement, name: string, getControlName: typeof controlName): string {
  if (name) return name;
  if (
    (node instanceof HTMLButtonElement || node instanceof HTMLAnchorElement) &&
    node.children.length === 0
  )
    return node.textContent?.trim() ?? '';
  return getControlName(node);
}

function nativeFact(node: HTMLElement, name: string, tools: PageTools): Fact | undefined {
  if (node.getAttribute('role')) return undefined;
  const role = tools.nativeRole(node, tools.fieldRole);
  if (!role) return undefined;
  name = tools.nativeName(node, name, tools.controlName);
  return name ? { role, name } : undefined;
}

function explicitFact(node: HTMLElement, name: string): Fact | undefined {
  const role = node.getAttribute('role');
  const roles = [
    'button',
    'checkbox',
    'combobox',
    'heading',
    'link',
    'radio',
    'switch',
    'tab',
    'textbox',
  ];
  if (!role || !roles.includes(role) || !name) return undefined;
  return { role, name };
}

function fact(node: HTMLElement, tools: PageTools): Fact | undefined {
  if (node.hasAttribute('aria-labelledby') || !tools.visible(node)) return undefined;
  const name = node.getAttribute('aria-label')?.trim() ?? '';
  if (node.tagName === 'DIV' || node.tagName === 'SPAN') return tools.explicitFact(node, name);
  return tools.nativeFact(node, name, tools);
}

function scan(limits: WebPageFactLimits, tools: PageTools): WebPageFacts {
  const elements: Fact[] = [];
  const links: string[] = [];
  let elementsTruncated = false;
  let linksTruncated = false;
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!(node instanceof HTMLElement)) continue;
    if (node instanceof HTMLAnchorElement && node.hasAttribute('href')) {
      if (links.length < limits.links) links.push(node.href);
      else linksTruncated = true;
    }
    const item = tools.fact(node, tools);
    if (item) {
      if (elements.length < limits.elements) elements.push(item);
      else elementsTruncated = true;
    }
    if (elementsTruncated && linksTruncated) break;
  }
  return { elements, links, elementsTruncated, linksTruncated };
}

/** Builds a self-contained browser expression; page evaluation cannot capture module closures. */
export function pageEnumeration(limits: WebPageFactLimits): string {
  if (
    !Number.isSafeInteger(limits.elements) ||
    limits.elements < 1 ||
    !Number.isSafeInteger(limits.links) ||
    limits.links < 1
  )
    throw new RangeError('Page fact limits must be positive safe integers.');
  const tools = `{visible:${visible.toString()},fieldRole:${fieldRole.toString()},nativeRole:${nativeRole.toString()},controlName:${controlName.toString()},nativeName:${nativeName.toString()},nativeFact:${nativeFact.toString()},explicitFact:${explicitFact.toString()},fact:${fact.toString()}}`;
  return `(${scan.toString()})(${JSON.stringify({ elements: limits.elements, links: limits.links })},${tools})`;
}
