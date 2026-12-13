import type {
  PortableRpcEnum,
  PortableRpcMessage,
  PortableRpcMethod,
  PortableRpcService,
} from '../../../../protocols/contracts/rpc';

type State = {
  messages: readonly PortableRpcMessage[];
  enums: readonly PortableRpcEnum[];
  services: readonly PortableRpcService[];
};

function validateReferences(
  all: readonly PortableRpcMessage[],
  messages: Map<string, PortableRpcMessage>,
  enums: Map<string, PortableRpcEnum>,
): void {
  for (const message of all)
    for (const field of message.fields) {
      if (field.type.kind === 'message' && !messages.has(field.type.name))
        throw new Error(
          `${message.name}.${field.name}: missing message descriptor ${field.type.name}`,
        );
      if (field.type.kind === 'enum' && !enums.has(field.type.name))
        throw new Error(
          `${message.name}.${field.name}: missing enum descriptor ${field.type.name}`,
        );
    }
}

function validateTypes(state: State): Map<string, PortableRpcMessage> {
  const messages = new Map(state.messages.map((message) => [message.name, message]));
  const enums = new Map(state.enums.map((item) => [item.name, item]));
  if (
    messages.size !== state.messages.length ||
    enums.size !== state.enums.length ||
    state.messages.some((m) => enums.has(m.name))
  )
    throw new Error('Duplicate message or enum descriptor');
  if (new Set(state.services.map((s) => s.name)).size !== state.services.length)
    throw new Error('Duplicate service descriptor');
  validateReferences(state.messages, messages, enums);
  return messages;
}

function validateRpcMethods(
  methods: readonly PortableRpcMethod[],
  messages: Map<string, PortableRpcMessage>,
): void {
  if (new Set(methods.map((m) => m.fullName)).size !== methods.length)
    throw new Error('Duplicate method descriptor');
  for (const method of methods) {
    if (!messages.has(method.input))
      throw new Error(`${method.fullName}: missing request message descriptor ${method.input}`);
    if (!messages.has(method.output))
      throw new Error(`${method.fullName}: missing response message descriptor ${method.output}`);
  }
}

function validateSelection(
  methods: readonly PortableRpcMethod[],
  selected: readonly string[],
): void {
  for (const name of selected) {
    const method = methods.find((item) => item.fullName === name);
    if (!method) throw new Error(`Unknown selected method: ${name}`);
    if (method.kind !== 'unary') throw new Error(`${name}: unsupported ${method.kind} method`);
  }
}

export function validateMethods(state: State, selected?: readonly string[]): void {
  const messages = validateTypes(state);
  const methods = state.services.flatMap((service) => service.methods);
  validateRpcMethods(methods, messages);
  validateSelection(methods, selected ?? []);
}
