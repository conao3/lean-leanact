import Leanact.Wire

namespace Leanact.Ssr

/-- Safe in both ordinary HTML text and quoted attribute values. Every ampersand
starts one complete entity, even when the input looks like an entity. -/
inductive Escaped : List Char → Prop where
  | nil : Escaped []
  | literal {c cs} : c ∉ ['<', '>', '&', '"', '\''] → Escaped cs → Escaped (c :: cs)
  | entity {s : String} {cs} : s ∈ ["&lt;", "&gt;", "&amp;", "&quot;", "&#x27;"] →
      Escaped cs → Escaped (s.toList ++ cs)

private def encode (c : Char) : List Char :=
  if c = '<' then "&lt;".toList
  else if c = '>' then "&gt;".toList
  else if c = '&' then "&amp;".toList
  else if c = '"' then "&quot;".toList
  else if c = '\'' then "&#x27;".toList
  else [c]

def escapeHtml (s : String) : String := String.ofList (s.toList.flatMap encode)

-- Stream into the output string without allocating intermediate character lists.
private def pushEscaped (acc : String) (c : Char) : String :=
  if c = '<' then acc ++ "&lt;"
  else if c = '>' then acc ++ "&gt;"
  else if c = '&' then acc ++ "&amp;"
  else if c = '"' then acc ++ "&quot;"
  else if c = '\'' then acc ++ "&#x27;"
  else acc.push c

private theorem pushEscaped_toList (acc : String) (c : Char) :
    (pushEscaped acc c).toList = acc.toList ++ encode c := by
  unfold pushEscaped encode
  repeat' split
  all_goals simp_all

private theorem foldEscaped_toList (cs : List Char) (acc : String) :
    (cs.foldl pushEscaped acc).toList = acc.toList ++ cs.flatMap encode := by
  induction cs generalizing acc with
  | nil => simp
  | cons c cs ih => simp only [List.foldl_cons, ih, pushEscaped_toList, List.flatMap_cons,
      List.append_assoc]

private def escapeHtmlFast (s : String) : String := s.foldl pushEscaped ""

@[csimp] private theorem escapeHtml_eq_fast : escapeHtml = escapeHtmlFast := by
  funext s
  apply String.toList_injective
  simp [escapeHtml, escapeHtmlFast, String.foldl_eq_foldl_toList, foldEscaped_toList]

theorem escapeHtml_safe (s : String) : Escaped (escapeHtml s).toList := by
  simp only [escapeHtml, String.toList_ofList]
  induction s.toList with
  | nil => exact .nil
  | cons c cs ih =>
    simp only [List.flatMap_cons, encode]
    repeat' split
    · exact .entity (s := "&lt;") (by decide) ih
    · exact .entity (s := "&gt;") (by decide) ih
    · exact .entity (s := "&amp;") (by decide) ih
    · exact .entity (s := "&quot;") (by decide) ih
    · exact .entity (s := "&#x27;") (by decide) ih
    · exact .literal (by simp_all) ih

private def quotedAttr (name value : String) : String :=
  " " ++ name ++ "=\"" ++ escapeHtml value ++ "\""

theorem attribute_safe (name value : String) :
    ∃ encoded : String, quotedAttr name value = " " ++ name ++ "=\"" ++ encoded ++ "\"" ∧
      Escaped encoded.toList :=
  ⟨_, rfl, escapeHtml_safe value⟩

private def dataName (name : String) : Bool :=
  (name.startsWith "aria-" || name.startsWith "data-") &&
    name.toList.all fun c => c.isLower || c.isDigit || c == '-'

private def renderAttr : WAttr → Except String String
  | .key _ | .on .. => .ok ""
  | .prop name value =>
    let n := match name with
      | "className" => "class"
      | "htmlFor" => "for"
      | "tabIndex" => "tabindex"
      | _ => name
    if dataName n || ["class", "for", "id", "title", "name", "role", "type", "placeholder",
        "tabindex", "value", "lang", "dir"].contains n then
      .ok (quotedAttr n value)
    else .error ("unsupported string attribute: " ++ name)
  | .boolProp name value =>
    if dataName name then .ok (quotedAttr name (toString value))
    else if ["checked", "disabled", "required", "readOnly", "autoFocus", "multiple",
        "hidden"].contains name then
      .ok (if value then quotedAttr name.toLower "" else "")
    else .error ("unsupported boolean attribute: " ++ name)

private def tags := ["div", "span", "button", "form", "label", "ul", "ol", "li",
  "h1", "h2", "h3", "p", "section", "header", "main", "footer", "nav", "article",
  "aside", "a", "code", "strong", "small", "input", "hr", "br"]

/-- Adjacent text nodes need a boundary for React hydration, including across fragments. -/
private structure Output where
  html : String := ""
  afterText : Bool := false

mutual
private def render (out : Output) : Wire → Except String Output
  | .text value =>
    let sep := if out.afterText && !value.isEmpty then "<!-- -->" else ""
    .ok ⟨out.html ++ sep ++ escapeHtml value, out.afterText || !value.isEmpty⟩
  | .fragment cs => renderList out cs
  | .foreign name .. => .error ("foreign component requires React: " ++ name)
  | .elem tag attrs cs => do
    unless tags.contains tag do throw ("unsupported element: " ++ tag)
    let start ← attrs.foldlM (fun html a => do pure (html ++ (← renderAttr a)))
      (out.html ++ "<" ++ tag)
    if ["input", "br", "hr"].contains tag then
      unless cs.isEmpty do throw ("children on void element: " ++ tag)
      return ⟨start ++ "/>", false⟩
    let body ← renderList ⟨start ++ ">", false⟩ cs
    return ⟨body.html ++ "</" ++ tag ++ ">", false⟩
termination_by structural w => w

private def renderList (out : Output) : List Wire → Except String Output
  | [] => .ok out
  | c :: cs => do renderList (← render out c) cs
termination_by structural cs => cs
end

/-- Render ordinary HTML fragments, rejecting unsupported markup and raw text contexts. -/
def renderToString (wire : Wire) : Except String String :=
  (render {} wire).map Output.html

theorem text_safe (value html : String) (h : renderToString (.text value) = .ok html) :
    Escaped html.toList := by
  simp [renderToString, render, Except.map] at h
  subst html
  exact escapeHtml_safe value

end Leanact.Ssr
