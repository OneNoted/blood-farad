const encoder = new TextEncoder()
const decoder = new TextDecoder()

export class FaradError extends Error {
  constructor({ message, line }) {
    super(message)
    this.name = "FaradError"
    this.line = line
  }
}

export async function load(source) {
  const { instance } = await (source instanceof Uint8Array
    ? WebAssembly.instantiate(source)
    : WebAssembly.instantiateStreaming(source))
  const { memory, blood_alloc, blood_free, farad_answer, __wasm_call_ctors } = instance.exports
  __wasm_call_ctors?.()
  let room = 1 << 18

  const borrow = (size, use) => {
    const at = blood_alloc(size, 16) >>> 0
    if (at === 0) throw new RangeError("Farad is out of memory")
    try {
      return use(at)
    } finally {
      blood_free(at, size)
    }
  }

  const ask = (request) => {
    const bytes = encoder.encode(JSON.stringify(request))
    const text = borrow(bytes.length, (input) => {
      new Uint8Array(memory.buffer, input, bytes.length).set(bytes)
      const attempt = (size) =>
        borrow(size, (output) => {
          const length = farad_answer(input, bytes.length, output, size) >>> 0
          if (length <= size) return decoder.decode(new Uint8Array(memory.buffer, output, length))
          room = length * 2
          return null
        })
      return attempt(room) ?? attempt(room)
    })
    const { value, error } = JSON.parse(text)
    if (error) throw new FaradError(error)
    return value
  }

  return {
    describe: (netlist) => ask({ ask: "describe", netlist }),
    operate: (netlist, changes = "") => ask({ ask: "operate", netlist, changes }),
    run: (netlist, analysis, changes = "") => ask({ ask: "run", netlist, analysis, changes }),
    session: (session, files) => ask({ ask: "session", session, files }),
  }
}
