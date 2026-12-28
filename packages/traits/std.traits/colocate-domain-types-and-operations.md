---
name: colocate-domain-types-and-operations
path: "**/*.{ts,tsx,mts,cts}"
subject: Core domain types and the functions that operate on them or build them from another domain type.
assertion: Each core domain type has its own module, which exports the functions that operate on it. A function that builds the type from another domain type lives in the module of the type it returns, named from<Source> and called through that module, instead of being a private helper where it is called. Consumers such as tool adapters import these definitions instead of declaring domain types and their operations inline. Exempt are a type that only describes its own module's options or parameters and that nothing else imports, a helper that serves only its own module's workflow, a closure over the enclosing operation's local values, and a direct call to a schema's own constructor.
purpose: Make domain behavior discoverable beside its data model and keep adapters from owning domain logic.
---

```diff
 // Invoice.ts
 export const Invoice = S.Struct({ id: InvoiceId, total: Money })
+export const fromOrder = (order: Order) => Invoice.make({ id: order.id, total: order.total })
+export const isOverdue = (invoice: Invoice, now: Date) => invoice.dueAt < now

-// isInvoiceOverdue.ts
-export const isInvoiceOverdue = (invoice: Invoice, now: Date) => invoice.dueAt < now

 // Billing.ts
-const invoiceOf = (order: Order) => Invoice.make({ id: order.id, total: order.total })
-const invoice = invoiceOf(order)
+const invoice = Invoice.fromOrder(order)
```
