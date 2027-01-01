import type { sendToKoreader } from "./books-slice";
import { call } from "typed-redux-saga";
import { transferBooks, transferError } from "~/lib/koreader/transfer";
import { BookService } from "~/lib/stores/book-store";

export function* sendToKoreaderSaga(action: ReturnType<typeof sendToKoreader>) {
  const [request, failed] = action.payload;
  try {
    const result = yield* call(transferBooks, request, BookService.getBookData);
    yield* call(request.report, result);
  } catch (error) {
    yield* call(failed, transferError(error));
  }
}
