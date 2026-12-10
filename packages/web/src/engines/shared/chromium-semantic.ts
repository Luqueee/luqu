import { InconclusiveDiscovery, StaleSemanticNode } from '../../driver';
import type { SemanticFact, SemanticSource } from '../../driver';

type AxNode = { ignored: boolean; role?: { value?: unknown }; name?: { value?: unknown } };
type DomNode = {
  nodeName: string;
  attributes?: readonly string[];
};

interface ProtocolSession {
  send(method: 'DOM.enable'): Promise<unknown>;
  send(method: 'DOM.getDocument', params: { depth: number }): Promise<unknown>;
  send(
    method: 'Runtime.evaluate',
    params: { expression: string; objectGroup: string },
  ): Promise<{ result: { objectId?: string } }>;
  send(
    method: 'Runtime.callFunctionOn',
    params: {
      objectId: string;
      functionDeclaration: string;
      returnByValue?: boolean;
      objectGroup?: string;
    },
  ): Promise<{ result: { objectId?: string; value?: unknown; subtype?: string } }>;
  send(method: 'Runtime.releaseObjectGroup', params: { objectGroup: string }): Promise<unknown>;
  send(method: 'DOM.requestNode', params: { objectId: string }): Promise<{ nodeId: number }>;
  send(
    method: 'DOM.describeNode',
    params: { nodeId: number; depth: number },
  ): Promise<{ node: DomNode }>;
  send(
    method: 'Accessibility.getPartialAXTree',
    params: { nodeId: number; fetchRelatives: boolean },
  ): Promise<{ nodes: AxNode[] }>;
}

const supported = [
  'button',
  'checkbox',
  'combobox',
  'form',
  'heading',
  'image',
  'link',
  'radio',
  'switch',
  'tab',
  'textbox',
];

function semantic(node: AxNode): SemanticFact | undefined {
  if (node.ignored) return undefined;
  const role = node.role?.value;
  const name = node.name?.value;
  if (
    typeof role !== 'string' ||
    !supported.includes(role) ||
    typeof name !== 'string' ||
    !name.trim()
  )
    return undefined;
  return { role: role === 'image' ? 'img' : role, name };
}

function rejectStaleNode(error: unknown): never {
  if (
    error instanceof Error &&
    /Protocol error \((?:DOM\.describeNode|Accessibility\.getPartialAXTree)\): Could not find node with given id(?:\.|$)/.test(
      error.message,
    )
  )
    throw new StaleSemanticNode();
  throw error;
}

async function readNode(
  client: ProtocolSession,
  objectId: string,
  index: number,
): Promise<SemanticFact[]> {
  const result = (
    await client.send('Runtime.callFunctionOn', {
      objectId,
      functionDeclaration: `function() { const node = this[${index}]; return node.nodeType === 1 ? node : null; }`,
      objectGroup: 'luqu-discovery',
    })
  ).result;
  if (result.subtype === 'null') return [];
  if (!result.objectId) throw new InconclusiveDiscovery('Discovery node disappeared.');
  const { nodeId } = await client.send('DOM.requestNode', { objectId: result.objectId });
  if (!nodeId) throw new InconclusiveDiscovery('Discovery node disappeared.');
  const node = (await client.send('DOM.describeNode', { nodeId, depth: 0 }).catch(rejectStaleNode))
    .node;
  if (node.nodeName === 'IFRAME' || node.nodeName === 'FRAME')
    throw new InconclusiveDiscovery('Discovery cannot establish uniqueness across frames.');
  if (
    node.nodeName === 'INPUT' &&
    node.attributes?.some(
      (value, position, attributes) =>
        position % 2 === 0 &&
        value === 'type' &&
        attributes[position + 1]?.toLowerCase() === 'password',
    )
  )
    return [];
  const raw = (
    await client
      .send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
      .catch(rejectStaleNode)
  ).nodes;
  return raw.flatMap((item) => {
    const fact = semantic(item);
    return fact ? [fact] : [];
  });
}

export function semanticSession(client: ProtocolSession, limit: number): SemanticSource {
  return {
    async open() {
      await client.send('DOM.enable');
      await client.send('DOM.getDocument', { depth: 0 });
      const budget = Math.min(limit * 100, 100_000);
      const expression = `(() => {
        const nodes = [];
        const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ALL);
        if (document.documentElement) nodes.push(document.documentElement);
        while (nodes.length <= ${budget} && walker.nextNode()) nodes.push(walker.currentNode);
        return nodes;
      })()`;
      const objectId = (
        await client.send('Runtime.evaluate', {
          expression,
          objectGroup: 'luqu-discovery',
        })
      ).result.objectId;
      if (!objectId) throw new InconclusiveDiscovery('Discovery could not scan the document.');
      const length = (
        await client.send('Runtime.callFunctionOn', {
          objectId,
          functionDeclaration: 'function() { return this.length; }',
          returnByValue: true,
        })
      ).result.value;
      if (typeof length !== 'number') throw new InconclusiveDiscovery('Discovery scan failed.');
      return {
        length,
        truncated: length > budget,
        read: (index) => readNode(client, objectId, index),
        close: async () => {
          await client.send('Runtime.releaseObjectGroup', { objectGroup: 'luqu-discovery' });
        },
      };
    },
  };
}
