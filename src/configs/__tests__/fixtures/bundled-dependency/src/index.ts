import { err, messageChain } from "ts-explicit-errors"

export const message: string = messageChain(err("bundled", undefined))
