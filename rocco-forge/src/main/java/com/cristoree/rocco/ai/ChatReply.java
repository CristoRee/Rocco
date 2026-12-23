package com.cristoree.rocco.ai;

// Resultado de pedirle una respuesta a un proveedor. El tipo de falla decide que hace el
// router: casi todas pasan al proveedor siguiente, y algunas dejan al proveedor "en pausa".
public record ChatReply(boolean ok, String text, String error, Failure failure, String provider, String model)
{
    public enum Failure
    {
        NONE,
        // No hay clave, o el proveedor esta apagado en la config.
        NOT_CONFIGURED,
        // Clave invalida o sin permiso.
        AUTH,
        // Se acabo el cupo gratis o hay demasiadas consultas seguidas.
        RATE_LIMIT,
        // El modelo no existe o fue retirado.
        MODEL_MISSING,
        // El filtro de contenido del proveedor bloqueo la respuesta.
        BLOCKED,
        // Se quedo sin tokens antes de escribir algo.
        TRUNCATED,
        // Sin conexion, tiempo de espera agotado, o Ollama cerrado.
        NETWORK,
        // Error 5xx del proveedor.
        SERVER,
        // La peticion no le gusto al proveedor por otro motivo.
        BAD_REQUEST,
        // Llego algo que no se pudo leer.
        UNREADABLE
    }

    public static ChatReply success(String text, String provider, String model)
    {
        return new ChatReply(true, text, null, Failure.NONE, provider, model);
    }

    public static ChatReply fail(Failure failure, String error, String provider, String model)
    {
        return new ChatReply(false, null, error, failure, provider, model);
    }

    // Se quedo sin tokens a mitad de la respuesta: guarda lo que alcanzo a escribir (text), por si
    // al final hay que conformarse con eso.
    public static ChatReply cutShort(String partial, String error, String provider, String model)
    {
        return new ChatReply(false, partial, error, Failure.TRUNCATED, provider, model);
    }

    // Si la respuesta vino cortada, se queda con las frases enteras que alcanzo a escribir. Si no
    // llego a terminar ni una, sigue siendo una falla (y contesta otra IA o sus frases propias).
    public ChatReply keepWholeSentences()
    {
        if (ok || failure != Failure.TRUNCATED || text == null)
        {
            return this;
        }
        String whole = wholeSentences(text);
        return whole == null ? fail(failure, error, provider, model) : success(whole, provider, model);
    }

    // Hasta el ultimo punto, signo de exclamacion o de pregunta que cierra una frase (con las
    // comillas o el parentesis que lo sigan). Nada si no hay al menos una frase con sentido.
    static String wholeSentences(String text)
    {
        java.util.regex.Matcher matcher = SENTENCE_END.matcher(text);
        int end = -1;
        while (matcher.find())
        {
            end = matcher.end();
        }
        return end < MIN_SENTENCE ? null : text.substring(0, end).trim();
    }

    private static final java.util.regex.Pattern SENTENCE_END = java.util.regex.Pattern.compile("[.!?…]+[\"'”»)]*(?=\\s|$)");
    private static final int MIN_SENTENCE = 8;

    public ChatReply withSource(String provider, String model)
    {
        return new ChatReply(ok, text, error, failure, provider, model);
    }
}
