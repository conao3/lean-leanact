import Todo.View

/-!
The entry points compiled to TypeScript.
-/

namespace Todo.Api

open Leanact

def init : Model := program.init

def view (m : Model) : Wire := program.render m

def dispatch (rendered latest : Model) (handler : Nat) (payload : Payload) : Model × List Cmd :=
  program.dispatch rendered latest handler payload

def update (m : Model) (msg : Msg) : Model × List Cmd := program.update m msg

end Todo.Api
