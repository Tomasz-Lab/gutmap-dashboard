// Web Worker entry: loads the data and runs the filter engine off the main thread.
import { createWorkerHandler } from './handler'
import { createParquetLoader } from './loader'
import type { WorkerRequest, WorkerResponse } from './protocol'

// The app tsconfig uses the DOM lib; describe the bits of the worker scope we use.
interface WorkerScope {
  postMessage(message: WorkerResponse, transfer: Transferable[]): void
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
}

const scope = self as unknown as WorkerScope
const handle = createWorkerHandler(
  (message, transfer) => scope.postMessage(message, transfer ?? []),
  (baseUrl, versioned) => createParquetLoader({ baseUrl, versioned }),
)
scope.onmessage = (event) => {
  void handle(event.data)
}
