/// The program of the graphics chip. The phone compiles it when a picture is opened: Xcode can compile it
/// beforehand only after a separate download of its Metal tools.
enum PictureShader {
    static let corner = "pictureCorner"
    static let color = "pictureColor"

    static let source = """
    #include <metal_stdlib>
    using namespace metal;

    struct Corner {
        float4 position [[position]];
        float2 place;
    };

    // One triangle that is larger than the picture and so covers all of it.
    vertex Corner pictureCorner(uint index [[vertex_id]]) {
        float2 place = float2(index << 1 & 2, index & 2);
        return {float4(place.x * 2 - 1, 1 - place.y * 2, 0, 1), place};
    }

    // Adds the color to the grey level: R, G and B from Y, Cb and Cr, as docs/shared-pictures.md defines them.
    fragment float4 pictureColor(Corner corner [[stage_in]],
                                 texture2d<float> grey [[texture(0)]],
                                 texture2d<float> color [[texture(1)]],
                                 constant float &strength [[buffer(0)]]) {
        constexpr sampler smooth(filter::linear, address::clamp_to_edge);
        float level = grey.read(uint2(corner.position.xy)).r;
        // A stored byte is value x 16, and the value 8 is no color.
        float2 difference = (color.sample(smooth, corner.place).rg * 255 / 256 - 0.5) * strength;
        float3 shares = float3(1.402 * difference.y,
                               -0.344136 * difference.x - 0.714136 * difference.y,
                               1.772 * difference.x);
        return float4(saturate(level + shares), 1);
    }
    """
}
