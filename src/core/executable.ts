/** What every handler of the tool is: one input in, one answer out. */
export interface Executable<Input, Output> {
  execute: (input: Input) => Output
}
