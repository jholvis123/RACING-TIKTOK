namespace Racing.Domain;

/// <summary>Diccionario acotado: al llenarse olvida la clave más antigua.</summary>
internal sealed class RecentKeys<TValue>(int capacity)
{
    private readonly Dictionary<string, TValue> values = [];
    private readonly Queue<string> order = new();

    public bool TryGet(string key, out TValue? value) => values.TryGetValue(key, out value);

    public void Set(string key, TValue value)
    {
        if (!values.ContainsKey(key))
        {
            order.Enqueue(key);
            if (order.Count > capacity)
            {
                values.Remove(order.Dequeue());
            }
        }
        values[key] = value;
    }
}
