//! Public-fixture smoke test of the compute server (spec D3): extraction, retrieval and, with
//! an image path and a server that embeds images, vision. QAMILLE_DATA must point to a test directory, never an email account
//! store; the local server is found or started there (QAMILLE_SERVER_BIN overrides its path).
use qamille::application::compute::EmbeddingItem;
use qamille::domain::embedding::Role;

fn main() -> Result<(), String> {
    let client = qamille::infrastructure::compute_factory::current();
    let extracted = client.extract_document("example.txt", b"Temporary attachment contents").map_err(|e| e.message)?;
    assert_eq!(extracted, "Temporary attachment contents");
    let profile = client.embedding_profile().map_err(|e| e.message)?;
    println!("Vector space: {} ({} values).", profile.space.id, profile.space.dimensions);
    let query = client.embed(&profile, Role::Query, &[EmbeddingItem { title: "", text: "cats sitting on a sofa" }]).map_err(|e| e.message)?.remove(0);
    let documents = client.embed(&profile, Role::Document, &[
        EmbeddingItem { title: "Cats", text: "Two cats resting together on a sofa" },
        EmbeddingItem { title: "Invoice", text: "Payment for consulting services due next month" },
    ]).map_err(|e| e.message)?;
    let (relevant, unrelated) = (&documents[0], &documents[1]);
    let similarity = |vector: &[f32]| profile.space.score(&query, vector);
    assert!(similarity(relevant) > similarity(unrelated));
    println!("Text retrieval OK.");
    if let Some(path) = std::env::args().nth(1) {
        let image = std::fs::read(path).map_err(|e| e.to_string())?;
        let visual = client.embed_image(&profile, "image/png", &image).map_err(|e| e.message)?;
        println!("Image/text similarity: {:.4}; irrelevant text: {:.4}", similarity(&visual), similarity(unrelated));
        assert!(similarity(&visual) > similarity(unrelated));
        println!("Vision retrieval OK.");
    }
    Ok(())
}
